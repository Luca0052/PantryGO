import { MeasurementUnit } from '../constants/pantryConstants';

export interface EssentialProductRule {
  readonly id: string;
  readonly householdId: string;
  readonly name: string;
  readonly normalizedName: string;
  readonly preferredUnit: MeasurementUnit | null;
  readonly createdAt: string;
}

export interface EssentialItemsRepository {
  listByHousehold(householdId: string): Promise<readonly EssentialProductRule[]>;
  isEssential(householdId: string, normalizedName: string): Promise<boolean>;
  markEssential(
    householdId: string,
    name: string,
    normalizedName: string,
    preferredUnit: MeasurementUnit | null,
  ): Promise<EssentialProductRule>;
  unmarkEssential(householdId: string, normalizedName: string): Promise<void>;
}
