export interface AppUpdateStatusInfo {
  readonly isSupported: boolean;
  readonly channel: string | null;
  readonly runtimeVersion: string | null;
  readonly currentUpdateId: string | null;
  readonly isEmbeddedLaunch: boolean;
}

export type AppUpdateActionOutcome =
  | { readonly status: 'not_supported' }
  | { readonly status: 'up_to_date' }
  | { readonly status: 'reloaded' };

export interface AppUpdatePort {
  getStatusInfo(): AppUpdateStatusInfo;
  checkAndApplyUpdate(): Promise<AppUpdateActionOutcome>;
}
