export declare function resolveWindowsOutputDirectory(
  projectRoot: string,
  config: { directories?: { output?: string } },
  args?: string[],
): string;

export declare function resolveWindowsArtifactPaths(
  projectRoot: string,
  version: string,
  config: {
    directories?: { output?: string };
    nsis?: { artifactName?: string };
    portable?: { artifactName?: string };
  },
): string[];

export declare function validateWindowsArtifacts(paths: string[], buildStartedAt: number): string[];
