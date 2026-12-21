/** Android only. Gets Drive app-folder tokens from Play services. Google matches the app by package name and signing certificate. No client id is passed. */
export interface GoogleDriveAuthPlugin {
  authorize(options: { interactive: boolean }): Promise<{ accessToken?: string }>;
  clearToken(options: { token: string }): Promise<void>;
}

export interface ICloudFilePlugin {
  available(): Promise<{ available: boolean }>;
  read(): Promise<{ data?: string; modifiedAt?: number }>;
  write(options: { data: string }): Promise<void>;
  remove(): Promise<void>;
}

/** The `code` of a rejected call. Any other value, or none, means unreachable. */
export const CLOUD_ERROR = {
    notSignedIn: "NOT_SIGNED_IN",
  unreachable: "UNREACHABLE",
} as const;
