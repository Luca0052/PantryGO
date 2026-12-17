import { SupabaseClient } from '@supabase/supabase-js';
import { InviteAccessDuration } from '../../domain/constants/pantryConstants';
import {
  Household,
  HouseholdInvite,
  HouseholdMember,
  HouseholdMemberSummary,
  isMembershipActive,
} from '../../domain/entities/Household';
import { ValidationError } from '../../domain/errors/AppError';
import { HouseholdRepository } from '../../domain/ports/HouseholdRepository';
import {
  HouseholdMemberRow,
  HouseholdRow,
  mapHouseholdMemberRow,
  mapHouseholdRow,
  mapSupabaseError,
} from './mappers';

interface ProfileNameRow {
  readonly id: string;
  readonly display_name: string | null;
}

interface HouseholdInviteRow {
  readonly id: string;
  readonly household_id: string;
  readonly code: string;
  readonly created_by: string;
  readonly expires_at: string | null;
  readonly access_duration?: InviteAccessDuration;
  readonly revoked_at: string | null;
  readonly created_at: string;
}

function mapInviteRow(row: HouseholdInviteRow): HouseholdInvite {
  return {
    id: row.id,
    householdId: row.household_id,
    code: row.code,
    createdBy: row.created_by,
    expiresAt: row.expires_at,
    accessDuration: row.access_duration ?? 'unlimited',
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

export class SupabaseHouseholdRepository implements HouseholdRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async getPrimaryHouseholdForUser(userId: string): Promise<Household | null> {
    const households = await this.listHouseholdsForUser(userId);
    return households[0] ?? null;
  }

  async listHouseholdsForUser(userId: string): Promise<readonly Household[]> {
    const nowIso = new Date().toISOString();
    const { data, error } = await this.supabase
      .from('household_members')
      .select('access_expires_at, household:households(*)')
      .eq('user_id', userId)
      .or(`access_expires_at.is.null,access_expires_at.gt.${nowIso}`)
      .order('created_at', { ascending: true });

    if (error) {
      throw mapSupabaseError(error, 'listHouseholdsForUser');
    }

    const rows = (data ?? []) as unknown as Array<{
      access_expires_at?: string | null;
      household: HouseholdRow | null;
    }>;
    return rows
      .filter((entry) => isMembershipActive({ accessExpiresAt: entry.access_expires_at }, nowIso))
      .map((entry) => entry.household)
      .filter((row): row is HouseholdRow => row !== null)
      .map(mapHouseholdRow);
  }

  async getMembership(householdId: string, userId: string): Promise<HouseholdMember | null> {
    const nowIso = new Date().toISOString();
    const { data, error } = await this.supabase
      .from('household_members')
      .select('*')
      .eq('household_id', householdId)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      throw mapSupabaseError(error, 'getMembership');
    }

    if (!data) {
      return null;
    }

    const mapped = mapHouseholdMemberRow(data as HouseholdMemberRow);
    return isMembershipActive(mapped, nowIso) ? mapped : null;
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

  async listMembers(householdId: string): Promise<readonly HouseholdMemberSummary[]> {
    const nowIso = new Date().toISOString();
    const { data: memberRows, error: membersError } = await this.supabase
      .from('household_members')
      .select('*')
      .eq('household_id', householdId)
      .or(`access_expires_at.is.null,access_expires_at.gt.${nowIso}`)
      .order('created_at', { ascending: true });

    if (membersError) {
      throw mapSupabaseError(membersError, 'listHouseholdMembers');
    }

    const typedMembers = ((memberRows ?? []) as HouseholdMemberRow[]).filter((m) =>
      isMembershipActive({ accessExpiresAt: m.access_expires_at ?? null }, nowIso),
    );
    if (typedMembers.length === 0) {
      return [];
    }

    const userIds = typedMembers.map((m) => m.user_id);
    const { data: profileRows, error: profilesError } = await this.supabase
      .from('profiles')
      .select('id, display_name')
      .in('id', userIds);

    if (profilesError) {
      throw mapSupabaseError(profilesError, 'listMemberProfiles');
    }

    const nameByUserId = new Map<string, string | null>(
      ((profileRows ?? []) as ProfileNameRow[]).map((p) => [p.id, p.display_name]),
    );

    return typedMembers.map((m) => ({
      userId: m.user_id,
      displayName: nameByUserId.get(m.user_id) ?? null,
      role: m.role,
      joinedAt: m.created_at,
      accessExpiresAt: m.access_expires_at ?? null,
    }));
  }

  async removeMember(householdId: string, targetUserId: string): Promise<void> {
    const { error } = await this.supabase
      .from('household_members')
      .delete()
      .eq('household_id', householdId)
      .eq('user_id', targetUserId);

    if (error) {
      throw mapSupabaseError(error, 'removeHouseholdMember');
    }
  }

  async getActiveInvite(householdId: string): Promise<HouseholdInvite | null> {
    const nowIso = new Date().toISOString();
    const { data, error } = await this.supabase
      .from('household_invites')
      .select('*')
      .eq('household_id', householdId)
      .is('revoked_at', null)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw mapSupabaseError(error, 'getActiveHouseholdInvite');
    }

    return data ? mapInviteRow(data as HouseholdInviteRow) : null;
  }

  async createInvite(
    householdId: string,
    createdBy: string,
    code: string,
    expiresAtIso: string | null,
    accessDuration: InviteAccessDuration = 'unlimited',
  ): Promise<HouseholdInvite> {
    const { data, error } = await this.supabase
      .from('household_invites')
      .insert({
        household_id: householdId,
        code,
        created_by: createdBy,
        expires_at: expiresAtIso,
        access_duration: accessDuration,
      })
      .select('*')
      .single();

    if (error) {
      throw mapSupabaseError(error, 'createHouseholdInvite');
    }

    return mapInviteRow(data as HouseholdInviteRow);
  }

  async revokeInvite(householdId: string, inviteId: string): Promise<void> {
    const { error } = await this.supabase
      .from('household_invites')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', inviteId)
      .eq('household_id', householdId);

    if (error) {
      throw mapSupabaseError(error, 'revokeHouseholdInvite');
    }
  }

  async redeemInviteCode(normalizedCode: string, _userId: string): Promise<Household> {
    const { data, error } = await this.supabase.rpc('redeem_household_invite', {
      raw_invite_code: normalizedCode,
    });

    if (error) {
      if (error.message.includes('INVALID_OR_EXPIRED_INVITE')) {
        throw new ValidationError(
          'El código de invitación venció, fue revocado o no existe.',
          'INVALID_OR_EXPIRED_INVITE',
        );
      }
      throw mapSupabaseError(error, 'redeemHouseholdInvite');
    }

    return mapHouseholdRow(data as HouseholdRow);
  }
}
