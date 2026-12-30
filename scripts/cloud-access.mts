import { z } from 'zod';
import { cliCloud, CloudCommandError, reportCloudError } from './cloud-client.mts';

async function main() {
  const command = process.argv[2];
  if (!['invite', 'revoke', 'single_owner', 'invited'].includes(command)) {
    throw new CloudCommandError('Use cloud:access -- invite, revoke, single_owner, or invited.');
  }
  const { client, appUrl, inviteEmail } = cliCloud();
  const config = await client.from('lifeatlas_access_config').select('mode').eq('singleton', true).single();
  if (config.error) throw new CloudCommandError('Apply the LifeAtlas migrations to the dedicated staging project first.');
  if (command === 'single_owner' || command === 'invited') {
    const { error } = await client.rpc('lifeatlas_set_access_mode', { access_mode: command });
    if (error) throw new CloudCommandError('Access mode was not changed. Single-owner mode requires at most one admitted member.');
    console.log(`Staging access mode: ${command}`);
    return;
  }
  const email = z.email().max(254).safeParse(inviteEmail?.trim().toLowerCase());
  if (!email.success) throw new CloudCommandError('Set LIFEATLAS_INVITE_EMAIL locally for the intended staging account.');

  let accountId: string | undefined;
  for (let page = 1; ; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw new CloudCommandError('Could not check whether the intended staging account already exists.');
    accountId = data.users.find(user => user.email?.toLowerCase() === email.data)?.id;
    if (accountId || data.users.length < 100) break;
  }
  if (command === 'revoke') {
    if (!accountId) throw new CloudCommandError('The specified staging account could not be found.');
    const { error } = await client.rpc('lifeatlas_revoke_access', { account_id: accountId });
    if (error) throw new CloudCommandError('Could not revoke access.');
    console.log('Staging access revoked. The account and its data were retained.');
    return;
  }
  if (config.data.mode === 'single_owner') {
    const members = await client.from('lifeatlas_members').select('owner_id').is('revoked_at', null).limit(1);
    if (members.error) throw new CloudCommandError('Could not verify the current staging owner.');
    if (members.data[0] && members.data[0].owner_id !== accountId) throw new CloudCommandError('Single-owner staging already has a different owner.');
  }
  if (!accountId) {
    const { data, error } = await client.auth.admin.inviteUserByEmail(email.data, { redirectTo: `${appUrl}/auth/confirm` });
    if (error || !data.user) throw new CloudCommandError('Supabase could not send the invitation. Check Auth redirects and SMTP in staging.');
    accountId = data.user.id;
  }
  const { error } = await client.rpc('lifeatlas_admit', { account_id: accountId });
  if (error) throw new CloudCommandError('The account is not admitted. Resolve the staging access mode and retry the same address.');
  console.log(`Staging account admitted. Owner UUID: ${accountId}`);
}

void main().catch(reportCloudError);
