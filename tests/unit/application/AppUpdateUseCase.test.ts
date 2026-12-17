import { CheckAndApplyAppUpdateUseCase } from '../../../src/application/use-cases/updates/CheckAndApplyAppUpdateUseCase';
import { ExternalServiceError } from '../../../src/domain/errors/AppError';
import {
  AppUpdateActionOutcome,
  AppUpdatePort,
  AppUpdateStatusInfo,
} from '../../../src/domain/ports/AppUpdatePort';
import { FakeLogger } from '../../helpers/inMemoryAdapters';

class StubAppUpdatePort implements AppUpdatePort {
  constructor(
    private readonly nextOutcome: AppUpdateActionOutcome | Error,
    private readonly statusInfo: AppUpdateStatusInfo = {
      isSupported: true,
      channel: 'preview',
      runtimeVersion: '1.0.0',
      currentUpdateId: 'upd-1',
      isEmbeddedLaunch: true,
    },
  ) {}

  getStatusInfo(): AppUpdateStatusInfo {
    return this.statusInfo;
  }

  async checkAndApplyUpdate(): Promise<AppUpdateActionOutcome> {
    if (this.nextOutcome instanceof Error) {
      throw this.nextOutcome;
    }
    return this.nextOutcome;
  }
}

describe('CheckAndApplyAppUpdateUseCase', () => {
  it('should_return_up_to_date_or_reloaded_outcome_and_expose_status_metadata', async () => {
    // Arrange
    const logger = new FakeLogger();
    const useCase = new CheckAndApplyAppUpdateUseCase(
      new StubAppUpdatePort({ status: 'up_to_date' }),
      logger,
    );

    // Act
    const status = useCase.getStatus();
    const outcome = await useCase.execute();

    // Assert
    expect(status.channel).toBe('preview');
    expect(outcome.status).toBe('up_to_date');
    expect(logger.entries.some((entry) => entry.metadata?.action === 'check_ota_update')).toBe(
      true,
    );
  });

  it('should_wrap_unexpected_ota_network_errors_in_external_service_error', async () => {
    // Arrange
    const logger = new FakeLogger();
    const useCase = new CheckAndApplyAppUpdateUseCase(
      new StubAppUpdatePort(new Error('network timeout')),
      logger,
    );

    // Act & Assert
    await expect(useCase.execute()).rejects.toThrow(ExternalServiceError);
  });
});
