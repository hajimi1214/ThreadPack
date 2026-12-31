export declare function resolveWindowsOutputDirectory(
  projectRoot: string,
  config: { directories?: { output?: string } },
  args?: string[],
): string;

export declare function resolveWindowsPackageOptions(
  projectRoot: string,
  config: { directories?: { output?: string } },
  args?: string[],
): { outputDirectory: string; target: 'all' | 'setup' | 'portable' };

export declare function resolveWindowsArtifactPaths(
  projectRoot: string,
  version: string,
  config: {
    directories?: { output?: string };
    nsis?: { artifactName?: string };
    portable?: { artifactName?: string };
  },
  outputDirectory?: string,
): string[];

export declare function resolveWindowsBuilderCacheDirectory(outputDirectory: string): string;

export declare function createWindowsBuilderEnvironment<T extends Record<string, string | undefined>>(
  environment: T,
  outputDirectory: string,
  tempDirectory: string,
): T & { ELECTRON_BUILDER_CACHE: string; TEMP: string; TMP: string };

export declare function validateWindowsArtifacts(paths: string[], buildStartedAt: number): string[];
export declare function cleanWindowsPackageIntermediates(outputDirectory: string, buildStartedAt?: number): string[];

export declare function selectWindowsArtifactPaths(paths: string[], target: 'all' | 'setup' | 'portable'): string[];
export declare function writeWindowsArtifactChecksumManifest(paths: string[], outputDirectory: string): Promise<string>;
