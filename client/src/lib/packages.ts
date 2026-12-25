export type PackageType = 'elite' | 'standard' | 'beginner';

/** The packages by the names the package dialog gives them. */
export const PACKAGE_LABEL: Record<PackageType, string> = { elite: 'Elite Package', standard: 'Standard Package', beginner: 'Student Package' };
/** The same without the word: "Elite". */
export const packageShortName = (type: PackageType) => PACKAGE_LABEL[type].replace(' Package', '');
