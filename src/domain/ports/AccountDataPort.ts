export interface AccountDataPort {
  deleteOwnedHouseholdData(userId: string, householdId: string): Promise<void>;
}
