import { ExternalServiceError } from '../../../domain/errors/AppError';
import {
  AppUpdateActionOutcome,
  AppUpdatePort,
  AppUpdateStatusInfo,
} from '../../../domain/ports/AppUpdatePort';
import { LoggerPort } from '../../../domain/ports/LoggerPort';

export class CheckAndApplyAppUpdateUseCase {
  constructor(
    private readonly appUpdatePort: AppUpdatePort,
    private readonly logger: LoggerPort,
  ) {}

  getStatus(): AppUpdateStatusInfo {
    return this.appUpdatePort.getStatusInfo();
  }

  async execute(): Promise<AppUpdateActionOutcome> {
    try {
      const outcome = await this.appUpdatePort.checkAndApplyUpdate();
      this.logger.info('Checked for OTA app update', {
        action: 'check_ota_update',
        outcome: outcome.status,
      });
      return outcome;
    } catch (error) {
      this.logger.warn('Failed to check or apply OTA app update', {
        action: 'check_ota_update_failed',
        errorMessage: error instanceof Error ? error.message : 'UNKNOWN_ERROR',
      });
      throw new ExternalServiceError(
        'No pudimos buscar actualizaciones ahora. Revisá tu conexión e intentá de nuevo.',
        'OTA_UPDATE_CHECK_FAILED',
        error,
      );
    }
  }
}
