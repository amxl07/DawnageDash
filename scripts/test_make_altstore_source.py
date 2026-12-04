"""Tests for make-altstore-source.py. Run: python3 -m unittest scripts/test_make_altstore_source.py"""
import hashlib
import importlib.util
import json
import os
import plistlib
import struct
import tempfile
import unittest
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('make_altstore_source', os.path.join(HERE, 'make-altstore-source.py'))
mas = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mas)

BUNDLE_ID = 'com.dawnage.app.preview'


def macho(entitlements):
    """A thin arm64 Mach-O whose LC_CODE_SIGNATURE SuperBlob holds an entitlements blob (or no signature)."""
    if entitlements is None:
        return struct.pack('<IiiIIIII', 0xFEEDFACF, 0x0100000C, 0, 2, 0, 0, 0, 0)
    xml = plistlib.dumps(entitlements, fmt=plistlib.FMT_XML)
    filler = struct.pack('>II', 0xFADE0C02, 12) + b'\0' * 4  # a stand-in code directory slot
    ent_blob = struct.pack('>II', 0xFADE7171, 8 + len(xml)) + xml
    header_len = 12 + 8 * 2
    superblob = struct.pack('>III', 0xFADE0CC0, header_len + len(filler) + len(ent_blob), 2)
    superblob += struct.pack('>II', 0, header_len) + struct.pack('>II', 5, header_len + len(filler))
    superblob += filler + ent_blob
    header = struct.pack('<IiiIIIII', 0xFEEDFACF, 0x0100000C, 0, 2, 1, 16, 0, 0)
    command = struct.pack('<IIII', 0x1D, 16, 32 + 16, len(superblob))
    return header + command + superblob


def make_ipa(path, version='1.0.0', build='7', app_entitlements=None, extension_entitlements=None):
    info = {
        'CFBundleIdentifier': BUNDLE_ID, 'CFBundleShortVersionString': version, 'CFBundleVersion': build,
        'CFBundleExecutable': 'DawnagePreview', 'MinimumOSVersion': '16.4',
        'NSCameraUsageDescription': 'Camera for progress photos.',
        'NSHealthShareUsageDescription': 'Reads weight and steps.',
    }
    with zipfile.ZipFile(path, 'w') as archive:
        archive.writestr('Payload/DawnagePreview.app/Info.plist', plistlib.dumps(info, fmt=plistlib.FMT_BINARY))
        archive.writestr('Payload/DawnagePreview.app/DawnagePreview', macho(app_entitlements))
        archive.writestr('Payload/DawnagePreview.app/main.jsbundle', b'bundle')
        if extension_entitlements is not None:
            extension = {'CFBundleIdentifier': BUNDLE_ID + '.widgets', 'CFBundleExecutable': 'Widgets',
                         'NSLocationWhenInUseUsageDescription': 'Widget location.'}
            archive.writestr('Payload/DawnagePreview.app/PlugIns/Widgets.appex/Info.plist', plistlib.dumps(extension))
            archive.writestr('Payload/DawnagePreview.app/PlugIns/Widgets.appex/Widgets', macho(extension_entitlements))


APP_ENTITLEMENTS = {
    'application-identifier': 'ABCDE12345.' + BUNDLE_ID, 'com.apple.developer.team-identifier': 'ABCDE12345',
    'get-task-allow': False, 'com.apple.developer.healthkit': True, 'aps-environment': 'development',
}


class ReadIpaTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.ipa = os.path.join(self.tmp.name, 'Dawnage.ipa')

    def test_reads_identity_and_merges_app_and_extension_permissions(self):
        make_ipa(self.ipa, app_entitlements=APP_ENTITLEMENTS,
                 extension_entitlements={'com.apple.security.application-groups': ['group.' + BUNDLE_ID], 'get-task-allow': True})
        app = mas.read_ipa(self.ipa)
        self.assertEqual((app['bundle_id'], app['version'], app['build'], app['min_os']), (BUNDLE_ID, '1.0.0', '7', '16.4'))
        # application-identifier and team-identifier are implied; get-task-allow counts only when true.
        self.assertEqual(app['entitlements'], ['aps-environment', 'com.apple.developer.healthkit',
                                               'com.apple.security.application-groups', 'get-task-allow'])
        self.assertEqual(sorted(app['privacy']), ['NSCameraUsageDescription', 'NSHealthShareUsageDescription',
                                                  'NSLocationWhenInUseUsageDescription'])

    def test_an_unsigned_binary_has_no_entitlements(self):
        make_ipa(self.ipa, app_entitlements=None)
        self.assertEqual(mas.read_ipa(self.ipa)['entitlements'], [])


class BuildSourceTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def release(self, source, version, build, date='2026-12-04', notes='Notes'):
        ipa = os.path.join(self.tmp.name, f'Dawnage-{version}-{build}.ipa')
        make_ipa(ipa, version=version, build=build, app_entitlements=APP_ENTITLEMENTS)
        url = f'https://github.com/o/r/releases/download/ios-v{version}/Dawnage-{version}-{build}.ipa'
        return mas.build_source(source, ipa, url, 'https://example.test/altstore', date, notes), ipa

    def test_new_source_follows_the_altstore_spec(self):
        source, ipa = self.release(None, '1.0.0', '7')
        self.assertTrue(source['name'])
        [app] = source['apps']
        for key in ('name', 'bundleIdentifier', 'developerName', 'iconURL', 'localizedDescription', 'versions', 'appPermissions'):
            self.assertIn(key, app)
        self.assertEqual(app['bundleIdentifier'], BUNDLE_ID)
        self.assertEqual(app['iconURL'], 'https://example.test/altstore/icon.png')
        [entry] = app['versions']
        with open(ipa, 'rb') as handle:
            data = handle.read()
        self.assertEqual(entry['size'], len(data))
        self.assertEqual(entry['sha256'], hashlib.sha256(data).hexdigest())
        self.assertEqual((entry['version'], entry['buildVersion'], entry['minOSVersion']), ('1.0.0', '7', '16.4'))
        self.assertTrue(entry['downloadURL'].endswith('Dawnage-1.0.0-7.ipa'))
        self.assertEqual(app['appPermissions']['entitlements'], ['aps-environment', 'com.apple.developer.healthkit'])
        self.assertEqual(app['appPermissions']['privacy']['NSCameraUsageDescription'], 'Camera for progress photos.')
        json.dumps(source)  # serialisable

    def test_newest_version_first_and_never_a_duplicate_version_build(self):
        source, _ = self.release(None, '1.0.0', '7')
        source, _ = self.release(source, '1.0.1', '9')
        self.assertEqual([(v['version'], v['buildVersion']) for v in source['apps'][0]['versions']], [('1.0.1', '9'), ('1.0.0', '7')])
        source, _ = self.release(source, '1.0.1', '9', date='2026-12-05', notes='Rebuilt')
        versions = source['apps'][0]['versions']
        self.assertEqual([(v['version'], v['buildVersion']) for v in versions], [('1.0.1', '9'), ('1.0.0', '7')])
        self.assertEqual((versions[0]['date'], versions[0]['localizedDescription']), ('2026-12-05', 'Rebuilt'))

    def test_cli_writes_the_source_file(self):
        ipa = os.path.join(self.tmp.name, 'Dawnage-1.0.0-7.ipa')
        make_ipa(ipa, app_entitlements=APP_ENTITLEMENTS)
        out = os.path.join(self.tmp.name, 'altstore', 'apps.json')
        mas.main(['--ipa', ipa, '--source', out, '--download-url', 'https://example.test/a.ipa',
                  '--base-url', 'https://example.test/altstore', '--date', '2026-12-04'])
        with open(out) as handle:
            self.assertEqual(json.load(handle)['apps'][0]['versions'][0]['downloadURL'], 'https://example.test/a.ipa')


if __name__ == '__main__':
    unittest.main()
