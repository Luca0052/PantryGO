import { InviteAccessDuration } from '../constants/pantryConstants';
import {
  Household,
  HouseholdInvite,
  HouseholdMember,
  HouseholdMemberSummary,
} from '../entities/Household';

export interface HouseholdRepository {
  getPrimaryHouseholdForUser(userId: string): Promise<Household | null>;
  listHouseholdsForUser(userId: string): Promise<readonly Household[]>;
  getMembership(householdId: string, userId: string): Promise<HouseholdMember | null>;
  createHouseholdWithOwner(name: string, ownerUserId: string): Promise<Household>;
  listMembers(householdId: string): Promise<readonly HouseholdMemberSummary[]>;
  removeMember(householdId: string, targetUserId: string): Promise<void>;
  getActiveInvite(householdId: string): Promise<HouseholdInvite | null>;
  createInvite(
    householdId: string,
    createdBy: string,
    code: string,
    expiresAtIso: string | null,
    accessDuration?: InviteAccessDuration,
  ): Promise<HouseholdInvite>;
  revokeInvite(householdId: string, inviteId: string): Promise<void>;
  redeemInviteCode(normalizedCode: string, userId: string): Promise<Household>;
}

export interface ActiveHouseholdPreferencePort {
  getPreferredHouseholdId(userId: string): Promise<string | null>;
  setPreferredHouseholdId(userId: string, householdId: string): Promise<void>;
  clearPreferredHouseholdId?(userId: string): Promise<void>;
}
