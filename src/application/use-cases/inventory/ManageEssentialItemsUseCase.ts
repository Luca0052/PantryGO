import { normalizeProductName } from '../../../domain/constants/commonProducts';
import { MeasurementUnit } from '../../../domain/constants/pantryConstants';
import { validateItemName } from '../../../domain/entities/InventoryItem';
import { EssentialItemsRepository } from '../../../domain/ports/EssentialItemsRepository';
import { LoggerPort } from '../../../domain/ports/LoggerPort';
import { HouseholdAccessGuard } from '../../services/HouseholdAccessGuard';

export interface ToggleEssentialResult {
  readonly isEssential: boolean;
  readonly normalizedName: string;
}

export class ManageEssentialItemsUseCase {
  constructor(
    private readonly essentialItemsRepository: EssentialItemsRepository,
    private readonly guard: HouseholdAccessGuard,
    private readonly logger: LoggerPort,
  ) {}

  async listNormalizedNames(householdId: string): Promise<ReadonlySet<string>> {
    await this.guard.requireMembership(householdId);
    const rules = await this.essentialItemsRepository.listByHousehold(householdId);
    return new Set(rules.map((r) => r.normalizedName));
  }

  async toggleEssential(
    householdId: string,
    rawName: string,
    preferredUnit: MeasurementUnit | null,
  ): Promise<ToggleEssentialResult> {
    await this.guard.requireMembership(householdId);

    const validatedName = validateItemName(rawName);
    const normalizedName = normalizeProductName(validatedName);
    const currentlyEssential = await this.essentialItemsRepository.isEssential(
      householdId,
      normalizedName,
    );

    if (currentlyEssential) {
      await this.essentialItemsRepository.unmarkEssential(householdId, normalizedName);
      this.logger.info('Product unmarked as essential', {
        action: 'unmark_essential',
        entity: 'household_essential',
        entityId: normalizedName,
      });
      return { isEssential: false, normalizedName };
    }

    await this.essentialItemsRepository.markEssential(
      householdId,
      validatedName,
      normalizedName,
      preferredUnit,
    );
    this.logger.info('Product marked as essential', {
      action: 'mark_essential',
      entity: 'household_essential',
      entityId: normalizedName,
    });
    return { isEssential: true, normalizedName };
  }
}
