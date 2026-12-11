import { SupabaseClient } from '@supabase/supabase-js';
import { Household, HouseholdMember } from '../../domain/entities/Household';
import { HouseholdRepository } from '../../domain/ports/HouseholdRepository';
import {
  HouseholdMemberRow,
  HouseholdRow,
  mapHouseholdMemberRow,
  mapHouseholdRow,
  mapSupabaseError,
} from './mappers';

export class SupabaseHouseholdRepository implements HouseholdRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async getPrimaryHouseholdForUser(userId: string): Promise<Household | null> {
    const households = await this.listHouseholdsForUser(userId);
    return households[0] ?? null;
  }

  async listHouseholdsForUser(userId: string): Promise<readonly Household[]> {
    const { data, error } = await this.supabase
      .from('household_members')
      .select('household:households(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });

    if (error) {
      throw mapSupabaseError(error, 'listHouseholdsForUser');
    }

    const rows = (data ?? []) as unknown as Array<{ household: HouseholdRow | null }>;
    return rows
      .map((entry) => entry.household)
      .filter((row): row is HouseholdRow => row !== null)
      .map(mapHouseholdRow);
  }

  async getMembership(householdId: string, userId: string): Promise<HouseholdMember | null> {
    const { data, error } = await this.supabase
      .from('household_members')
      .select('*')
      .eq('household_id', householdId)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      throw mapSupabaseError(error, 'getMembership');
    }

    return data ? mapHouseholdMemberRow(data as HouseholdMemberRow) : null;
  }

  async createHouseholdWithOwner(name: string, _ownerUserId: string): Promise<Household> {
    const { data, error } = await this.supabase.rpc('create_household_with_owner', {
      household_name: name,
    });

    if (error) {
      throw mapSupabaseError(error, 'createHouseholdWithOwner');
    }

    return mapHouseholdRow(data as HouseholdRow);
  }
}
