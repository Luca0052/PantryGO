import { SupabaseClient } from '@supabase/supabase-js';
import { MeasurementUnit } from '../../domain/constants/pantryConstants';
import {
  EssentialItemsRepository,
  EssentialProductRule,
} from '../../domain/ports/EssentialItemsRepository';
import { mapSupabaseError } from './mappers';

interface EssentialItemRow {
  readonly id: string;
  readonly household_id: string;
  readonly name: string;
  readonly normalized_name: string;
  readonly preferred_unit: MeasurementUnit | null;
  readonly created_at: string;
}

function mapEssentialRow(row: EssentialItemRow): EssentialProductRule {
  return {
    id: row.id,
    householdId: row.household_id,
    name: row.name,
    normalizedName: row.normalized_name,
    preferredUnit: row.preferred_unit,
    createdAt: row.created_at,
  };
}

export class SupabaseEssentialItemsRepository implements EssentialItemsRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async listByHousehold(householdId: string): Promise<readonly EssentialProductRule[]> {
    const { data, error } = await this.supabase
      .from('household_essentials')
      .select('*')
      .eq('household_id', householdId)
      .order('name', { ascending: true });

    if (error) {
      throw mapSupabaseError(error, 'listEssentialsByHousehold');
    }

    return ((data ?? []) as EssentialItemRow[]).map(mapEssentialRow);
  }

  async isEssential(householdId: string, normalizedName: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('household_essentials')
      .select('id')
      .eq('household_id', householdId)
      .eq('normalized_name', normalizedName)
      .maybeSingle();

    if (error) {
      throw mapSupabaseError(error, 'checkIsEssential');
    }

    return data !== null;
  }

  async markEssential(
    householdId: string,
    name: string,
    normalizedName: string,
    preferredUnit: MeasurementUnit | null,
  ): Promise<EssentialProductRule> {
    const { data, error } = await this.supabase
      .from('household_essentials')
      .upsert(
        {
          household_id: householdId,
          name,
          normalized_name: normalizedName,
          preferred_unit: preferredUnit,
        },
        { onConflict: 'household_id,normalized_name' },
      )
      .select('*')
      .single();

    if (error) {
      throw mapSupabaseError(error, 'markEssential');
    }

    return mapEssentialRow(data as EssentialItemRow);
  }

  async unmarkEssential(householdId: string, normalizedName: string): Promise<void> {
    const { error } = await this.supabase
      .from('household_essentials')
      .delete()
      .eq('household_id', householdId)
      .eq('normalized_name', normalizedName);

    if (error) {
      throw mapSupabaseError(error, 'unmarkEssential');
    }
  }
}
