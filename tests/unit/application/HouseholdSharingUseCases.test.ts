import { HouseholdAccessGuard } from '../../../src/application/services/HouseholdAccessGuard';
import { ManageSessionUseCase } from '../../../src/application/use-cases/auth/ManageSessionUseCase';
import { SignInUseCase } from '../../../src/application/use-cases/auth/SignInUseCase';
import { SignUpAndCreateHouseholdUseCase } from '../../../src/application/use-cases/auth/SignUpAndCreateHouseholdUseCase';
import { ManageHouseholdSharingUseCase } from '../../../src/application/use-cases/households/ManageHouseholdSharingUseCase';
import { GetShoppingListUseCase } from '../../../src/application/use-cases/shopping/GetShoppingListUseCase';
import { ManageShoppingItemUseCase } from '../../../src/application/use-cases/shopping/ManageShoppingItemUseCase';
import { ForbiddenError, ValidationError } from '../../../src/domain/errors/AppError';
import {
  FakeAccountDataPort,
  FakeAuthPort,
  FakeLogger,
  InMemoryActiveHouseholdPreferenceAdapter,
  InMemoryHouseholdRepository,
  InMemoryInventoryRepository,
  InMemoryShoppingRepository,
} from '../../helpers/inMemoryAdapters';

describe('Shared household invites, membership, and switching use cases', () => {
  function setup() {
    const authPort = new FakeAuthPort();
    const householdRepo = new InMemoryHouseholdRepository();
    const shoppingRepo = new InMemoryShoppingRepository();
    const inventoryRepo = new InMemoryInventoryRepository();
    const preferencePort = new InMemoryActiveHouseholdPreferenceAdapter();
    const logger = new FakeLogger();
    const guard = new HouseholdAccessGuard(authPort, householdRepo);

    return {
      authPort,
      householdRepo,
      shoppingRepo,
      preferencePort,
      getShoppingList: new GetShoppingListUseCase(shoppingRepo, guard),
      manageShoppingItem: new ManageShoppingItemUseCase(
        shoppingRepo,
        inventoryRepo,
        guard,
        logger,
      ),
      signUp: new SignUpAndCreateHouseholdUseCase(
        authPort,
        householdRepo,
        logger,
        preferencePort,
      ),
      signIn: new SignInUseCase(authPort, householdRepo, logger, preferencePort),
      manageSession: new ManageSessionUseCase(
        authPort,
        householdRepo,
        new FakeAccountDataPort(),
        guard,
        logger,
        preferencePort,
      ),
      sharing: new ManageHouseholdSharingUseCase(
        householdRepo,
        guard,
        logger,
        preferencePort,
      ),
    };
  }

  it('should_allow_owner_to_generate_invite_and_second_user_to_join_during_signup_without_creating_spare_household', async () => {
    // Arrange
    const { authPort, householdRepo, signUp, sharing } = setup();
    const ownerSignup = await signUp.execute({
      email: 'sofia@ejemplo.com',
      password: 'PasswordSegura123',
      displayName: 'Sofía',
      householdName: 'Casa Palermo',
    });
    if (ownerSignup.status !== 'signed_in') throw new Error('Expected signed_in');

    const invite = await sharing.generateInvite(ownerSignup.household.id);

    // Act: roommate registers directly with the formatted invite code
    const formatted = `${invite.code.slice(0, 4)}-${invite.code.slice(4)}`;
    const memberSignup = await signUp.execute({
      email: 'martin@ejemplo.com',
      password: 'PasswordSegura123',
      displayName: 'Martín',
      householdName: '',
      inviteCode: formatted,
    });

    // Assert
    expect(memberSignup.status).toBe('signed_in');
    if (memberSignup.status === 'signed_in') {
      expect(memberSignup.household.id).toBe(ownerSignup.household.id);
      expect(householdRepo.households).toHaveLength(1);
    }

    // Non-owner member cannot generate or revoke invites
    authPort.currentSession =
      memberSignup.status === 'signed_in' ? memberSignup.session : null;
    await expect(sharing.generateInvite(ownerSignup.household.id)).rejects.toThrow(
      ForbiddenError,
    );
  });

  it('should_redeem_pending_invite_code_on_first_sign_in_after_email_confirmation', async () => {
    // Arrange
    const { authPort, householdRepo, signUp, signIn, sharing } = setup();
    householdRepo.seedMembership('hh-shared', 'user-owner', 'owner');
    authPort.currentSession = {
      userId: 'user-owner',
      email: 'owner@e.com',
      displayName: 'Owner',
    };
    const invite = await sharing.generateInvite('hh-shared');

    authPort.requireEmailConfirmation = true;
    const pendingSignup = await signUp.execute({
      email: 'invitado@ejemplo.com',
      password: 'PasswordSegura123',
      displayName: 'Invitado',
      householdName: '',
      inviteCode: invite.code,
    });
    expect(pendingSignup.status).toBe('confirmation_required');

    // Act: first sign-in after confirming email
    const signInResult = await signIn.execute({
      email: 'invitado@ejemplo.com',
      password: 'PasswordSegura123',
    });

    // Assert: joined shared household directly!
    expect(signInResult.household.id).toBe('hh-shared');
    expect(householdRepo.households).toHaveLength(1);
  });

  it('should_switch_between_households_and_allow_member_to_leave_safely', async () => {
    // Arrange
    const { authPort, householdRepo, manageSession, sharing } = setup();
    householdRepo.seedMembership('hh-1', 'user-owner', 'owner');
    authPort.currentSession = { userId: 'user-owner', email: 'o@e.com', displayName: null };
    const invite = await sharing.generateInvite('hh-1');

    // User B already owns hh-b and joins hh-1
    householdRepo.seedMembership('hh-b', 'user-b', 'owner');
    authPort.currentSession = { userId: 'user-b', email: 'b@e.com', displayName: null };
    const joined = await sharing.joinByInviteCode(invite.code);
    expect(joined.id).toBe('hh-1');

    // Active context now points to hh-1
    const afterJoin = await manageSession.getCurrentContext();
    expect(afterJoin?.household.id).toBe('hh-1');

    // Switch back to hh-b
    const switched = await manageSession.switchActiveHousehold('hh-b');
    expect(switched.id).toBe('hh-b');

    // Owner cannot leave own household
    await expect(sharing.leaveHousehold('hh-b')).rejects.toThrow(ValidationError);

    // Leave shared household hh-1
    const afterLeave = await sharing.leaveHousehold('hh-1');
    expect(afterLeave.id).toBe('hh-b');
    const membershipAfterLeave = await householdRepo.getMembership('hh-1', 'user-b');
    expect(membershipAfterLeave).toBeNull();
  });

  it('should_allow_owner_to_revoke_invite_and_remove_member', async () => {
    // Arrange
    const { authPort, householdRepo, sharing } = setup();
    householdRepo.seedMembership('hh-1', 'user-owner', 'owner');
    householdRepo.seedMembership('hh-1', 'user-member', 'member');
    authPort.currentSession = { userId: 'user-owner', email: 'o@e.com', displayName: null };

    const invite = await sharing.generateInvite('hh-1');

    // Act
    await sharing.revokeInvite('hh-1', invite.id);
    await sharing.removeMember('hh-1', 'user-member');

    // Assert
    await expect(sharing.removeMember('hh-1', 'user-owner')).rejects.toThrow(ValidationError);
    expect(await householdRepo.getMembership('hh-1', 'user-member')).toBeNull();

    authPort.currentSession = { userId: 'user-outsider', email: 'x@e.com', displayName: null };
    await expect(sharing.joinByInviteCode(invite.code)).rejects.toThrow(ValidationError);
  });

  it('should_support_1_day_1_month_and_unlimited_invites_and_expire_temporary_member_access', async () => {
    // Arrange
    const { authPort, householdRepo, manageSession, sharing } = setup();
    householdRepo.seedMembership('hh-owner', 'user-owner', 'owner');
    authPort.currentSession = { userId: 'user-owner', email: 'o@e.com', displayName: 'Luca' };

    // Act 1: generate 1-day invite and redeem as guest
    const oneDayInvite = await sharing.generateInvite('hh-owner', '1_day');
    expect(oneDayInvite.accessDuration).toBe('1_day');
    expect(oneDayInvite.expiresAt).not.toBeNull();

    authPort.currentSession = { userId: 'user-sister', email: 's@e.com', displayName: 'Hermana' };
    await sharing.joinByInviteCode(oneDayInvite.code);
    expect(await manageSession.hasActiveAccessToHousehold('hh-owner')).toBe(true);

    // Simulate 1-day expiration elapsed
    householdRepo.members = householdRepo.members.map((m) =>
      m.userId === 'user-sister'
        ? { ...m, accessExpiresAt: '2020-01-01T00:00:00.000Z' }
        : m,
    );

    // Assert: expired member immediately loses access and recovers into own empty household
    expect(await manageSession.hasActiveAccessToHousehold('hh-owner')).toBe(false);
    const recovered = await manageSession.recoverFromRevokedHousehold('hh-owner');
    expect(recovered?.household.id).not.toBe('hh-owner');

    // Act 2: owner generates unlimited invite
    authPort.currentSession = { userId: 'user-owner', email: 'o@e.com', displayName: 'Luca' };
    const unlimitedInvite = await sharing.generateInvite('hh-owner', 'unlimited');
    expect(unlimitedInvite.accessDuration).toBe('unlimited');
    expect(unlimitedInvite.expiresAt).toBeNull();
  });

  it('should_hide_owner_lists_and_prevent_auto_rejoin_when_member_is_removed', async () => {
    // Arrange
    const {
      authPort,
      signUp,
      manageSession,
      sharing,
      getShoppingList,
      manageShoppingItem,
    } = setup();

    const ownerSignup = await signUp.execute({
      email: 'luca@ejemplo.com',
      password: 'PasswordSegura123',
      displayName: 'Luca',
      householdName: 'Casa Luca',
    });
    if (ownerSignup.status !== 'signed_in') throw new Error('Expected signed_in');
    const ownerHouseholdId = ownerSignup.household.id;

    const ownerSnap = await getShoppingList.execute(ownerHouseholdId);
    await manageShoppingItem.addItem({
      householdId: ownerHouseholdId,
      shoppingListId: ownerSnap.list.id,
      name: 'Yerba mate',
      quantity: 1,
      unit: 'kg',
    });

    const invite = await sharing.generateInvite(ownerHouseholdId, '1_month');

    // Sister registers directly with invite code (without unrevoked code being revoked later)
    const sisterSignup = await signUp.execute({
      email: 'hermana@ejemplo.com',
      password: 'PasswordSegura123',
      displayName: 'Hermana',
      householdName: '',
      inviteCode: invite.code,
    });
    if (sisterSignup.status !== 'signed_in') throw new Error('Expected signed_in');

    // Before removal: sister sees Luca's shopping list
    const sharedBeforeKick = await getShoppingList.execute(ownerHouseholdId);
    expect(sharedBeforeKick.items).toHaveLength(1);

    // Act: Luca kicks sister out (even without revoking the invite code!)
    authPort.currentSession = ownerSignup.session;
    await sharing.removeMember(ownerHouseholdId, sisterSignup.session.userId);

    // Switch back to sister's device
    authPort.currentSession = sisterSignup.session;

    // Assert 1: Luca's shopping list is immediately forbidden with HOUSEHOLD_ACCESS_DENIED
    await expect(getShoppingList.execute(ownerHouseholdId)).rejects.toMatchObject({
      code: 'HOUSEHOLD_ACCESS_DENIED',
    });
    expect(await manageSession.hasActiveAccessToHousehold(ownerHouseholdId)).toBe(false);

    // Assert 2: recovering moves sister to her own brand-new empty household (0 items from Luca!)
    const recovered = await manageSession.recoverFromRevokedHousehold(ownerHouseholdId);
    expect(recovered).not.toBeNull();
    expect(recovered!.household.id).not.toBe(ownerHouseholdId);

    const sisterOwnList = await getShoppingList.execute(recovered!.household.id);
    expect(sisterOwnList.items).toHaveLength(0);

    // Assert 3: restarting / re-resolving session does NOT auto-rejoin Luca's household
    const afterRestart = await manageSession.getCurrentContext();
    expect(afterRestart?.household.id).toBe(recovered!.household.id);
  });
});
