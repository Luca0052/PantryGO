import { Household, HouseholdMember } from '../entities/Household';

export interface HouseholdRepository {
  getPrimaryHouseholdForUser(userId: string): Promise<Household | null>;
  listHouseholdsForUser(userId: string): Promise<readonly Household[]>;
  getMembership(householdId: string, userId: string): Promise<HouseholdMember | null>;
  createHouseholdWithOwner(name: string, ownerUserId: string): Promise<Household>;
}
