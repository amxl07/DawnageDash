#!/usr/bin/env python3
"""Create or update an AltStore source (apps.json) from a Dawnage .ipa. Standard library only.

Spec: https://faq.altstore.io/developers/make-a-source and .../updating-apps
- AltStore refuses an app whose entitlements or privacy keys are missing from the source, so both are
  read from the .ipa itself: entitlements from each binary's code signature, privacy keys from each
  Info.plist (the app and its extensions). application-identifier and team-identifier are implied.
- The newest version goes first in `versions`; a version+build that is already listed is replaced.

Usage: make-altstore-source.py --ipa X.ipa --source altstore/apps.json --download-url URL --base-url URL
"""
import argparse
import copy
import datetime
import hashlib
import json
import os
import plistlib
import re
import struct
import sys
import zipfile

LC_CODE_SIGNATURE = 0x1D
CSMAGIC_EMBEDDED_SIGNATURE = 0xFADE0CC0
CSMAGIC_EMBEDDED_ENTITLEMENTS = 0xFADE7171
CPU_TYPE_ARM64 = 0x0100000C
IMPLIED = {'application-identifier', 'com.apple.developer.team-identifier'}
PRIVACY_KEY = re.compile(r'^(NS)?.+UsageDescription.*$')

APP_NAME = 'Dawnage'
SOURCE_META = {
    'name': 'Dawnage',
    'identifier': 'com.dawnage.altstore',
    'subtitle': 'Dawnage test builds for iPhone.',
    'description': 'Test builds of the Dawnage coaching app, installed with AltStore or SideStore.',
    'tintColor': '#DC6444',
}
APP_META = {
    'name': APP_NAME,
    'developerName': 'Dawnage',
    'subtitle': 'Daily check-ins, training and coaching.',
    'localizedDescription': 'Dawnage test build. Check in daily, log workouts and stay in touch with your coach.',
    'tintColor': '#DC6444',
    'category': 'lifestyle',
    'screenshots': [],
}


def _macho_slice(data):
    """Offset of the arm64 (or only) 64-bit Mach-O slice, or None."""
    (magic,) = struct.unpack_from('<I', data, 0)
    if magic == 0xFEEDFACF:
        return 0
    (big,) = struct.unpack_from('>I', data, 0)
    if big in (0xCAFEBABE, 0xCAFEBABF):
        wide = big == 0xCAFEBABF
        (count,) = struct.unpack_from('>I', data, 4)
        offsets = []
        for index in range(count):
            if wide:
                cputype, _, offset, _, _, _ = struct.unpack_from('>iiQQII', data, 8 + index * 32)
            else:
                cputype, _, offset, _, _ = struct.unpack_from('>iiIII', data, 8 + index * 20)
            offsets.append((cputype & 0xFFFFFFFF, offset))
        for cputype, offset in offsets:
            if cputype == CPU_TYPE_ARM64:
                return offset
        return offsets[0][1] if offsets else None
    return None


def macho_entitlements(data):
    """Entitlements embedded in a Mach-O code signature; {} when the binary is unsigned."""
    base = _macho_slice(data)
    if base is None or struct.unpack_from('<I', data, base)[0] != 0xFEEDFACF:
        return {}
    ncmds = struct.unpack_from('<I', data, base + 16)[0]
    offset = base + 32
    for _ in range(ncmds):
        cmd, size = struct.unpack_from('<II', data, offset)
        if cmd == LC_CODE_SIGNATURE:
            dataoff, _ = struct.unpack_from('<II', data, offset + 8)
            blob = base + dataoff
            magic, _, count = struct.unpack_from('>III', data, blob)
            if magic != CSMAGIC_EMBEDDED_SIGNATURE:
                return {}
            for index in range(count):
                _, slot = struct.unpack_from('>II', data, blob + 12 + index * 8)
                slot_magic, slot_length = struct.unpack_from('>II', data, blob + slot)
                if slot_magic == CSMAGIC_EMBEDDED_ENTITLEMENTS:
                    return plistlib.loads(data[blob + slot + 8:blob + slot + slot_length])
            return {}
        offset += size
    return {}


def read_ipa(path):
    """Identity, merged entitlement keys and privacy descriptions of the app and its extensions."""
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        app_plists = [n for n in names if re.fullmatch(r'Payload/[^/]+\.app/Info\.plist', n)]
        if len(app_plists) != 1:
            raise ValueError(f'{path}: expected one Payload/*.app, found {len(app_plists)}')
        app_dir = app_plists[0][:-len('Info.plist')]
        bundles = [app_dir] + sorted(n[:-len('Info.plist')] for n in names
                                     if re.fullmatch(re.escape(app_dir) + r'PlugIns/[^/]+\.appex/Info\.plist', n))
        infos, entitlements = [], []
        for bundle in bundles:
            info = plistlib.loads(archive.read(bundle + 'Info.plist'))
            infos.append(info)
            executable = bundle + info['CFBundleExecutable']
            entitlements.append(macho_entitlements(archive.read(executable)) if executable in names else {})
    keys = set()
    for bundle_entitlements in entitlements:
        for key, value in bundle_entitlements.items():
            # AltStore drops get-task-allow when it is false.
            if key in IMPLIED or (key == 'get-task-allow' and value is not True):
                continue
            keys.add(key)
    privacy = {}
    for info in infos:
        for key, value in info.items():
            if PRIVACY_KEY.match(key) and isinstance(value, str):
                privacy.setdefault(key, value)
    main = infos[0]
    return {
        'bundle_id': main['CFBundleIdentifier'],
        'version': str(main['CFBundleShortVersionString']),
        'build': str(main['CFBundleVersion']),
        'min_os': main.get('MinimumOSVersion'),
        'entitlements': sorted(keys),
        'privacy': dict(sorted(privacy.items())),
    }


def build_source(source, ipa_path, download_url, base_url, date, notes):
    """The source with this .ipa as its newest version (replacing an identical version+build)."""
    info = read_ipa(ipa_path)
    with open(ipa_path, 'rb') as handle:
        data = handle.read()
    icon = base_url.rstrip('/') + '/icon.png'
    source = copy.deepcopy(source) if source else {**SOURCE_META, 'apps': [], 'news': []}
    source['iconURL'] = icon
    apps = source.setdefault('apps', [])
    app = next((a for a in apps if a.get('bundleIdentifier') == info['bundle_id']), None)
    if app is None:
        app = {**APP_META, 'bundleIdentifier': info['bundle_id'], 'versions': [], 'appPermissions': {}}
        apps.append(app)
    app['iconURL'] = icon
    entry = {
        'version': info['version'],
        'buildVersion': info['build'],
        'date': date,
        'localizedDescription': notes,
        'downloadURL': download_url,
        'size': len(data),
        'sha256': hashlib.sha256(data).hexdigest(),
    }
    if info['min_os']:
        entry['minOSVersion'] = info['min_os']
    versions = app.setdefault('versions', [])
    same = [i for i, v in enumerate(versions) if (v.get('version'), v.get('buildVersion')) == (entry['version'], entry['buildVersion'])]
    if same:
        versions[same[0]] = entry
        for index in reversed(same[1:]):
            del versions[index]
    else:
        versions.insert(0, entry)
    if versions[0] is entry:
        app['appPermissions'] = {'entitlements': info['entitlements'], 'privacy': info['privacy']}
    return source


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--ipa', required=True)
    parser.add_argument('--source', required=True, help='apps.json to create or update')
    parser.add_argument('--download-url', required=True, help='public URL of this .ipa')
    parser.add_argument('--base-url', required=True, help='public URL of the folder holding apps.json and icon.png')
    parser.add_argument('--date', default=datetime.date.today().isoformat())
    parser.add_argument('--notes')
    args = parser.parse_args(argv)
    existing = None
    if os.path.exists(args.source):
        with open(args.source) as handle:
            existing = json.load(handle)
    info = read_ipa(args.ipa)
    notes = args.notes or f"Test build {info['version']} ({info['build']})."
    source = build_source(existing, args.ipa, args.download_url, args.base_url, args.date, notes)
    os.makedirs(os.path.dirname(os.path.abspath(args.source)), exist_ok=True)
    with open(args.source, 'w') as handle:
        json.dump(source, handle, indent=2)
        handle.write('\n')
    print(f"{args.source}: {info['bundle_id']} {info['version']} ({info['build']}), "
          f"{len(info['entitlements'])} entitlements, {len(info['privacy'])} privacy keys")
    return 0


if __name__ == '__main__':
    sys.exit(main())
