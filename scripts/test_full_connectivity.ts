import dotenv from 'dotenv';
dotenv.config();

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

const client = createClient(supabaseUrl, supabaseKey);

async function testFullConnectivity() {
  console.log('--- TEST 1: Admin Login (bytedav@gmail.com) ---');
  const { data: adminAuth, error: adminAuthErr } = await client.auth.signInWithPassword({
    email: 'bytedav@gmail.com',
    password: '123456789'
  });

  if (adminAuthErr || !adminAuth.session) {
    console.error('❌ Admin login failed:', adminAuthErr);
    return;
  }
  console.log('✅ Admin login success, user id:', adminAuth.user.id);

  // Check is_admin RPC
  const { data: isAdminRpc, error: rpcErr } = await client.rpc('is_admin');
  console.log('Admin RPC is_admin() result:', isAdminRpc, 'Error:', rpcErr);

  // Test admin metrics query
  const { data: stores, error: storesErr } = await client.from('stores').select('id, username, balance, isDisabled');
  console.log('Admin reading stores:', stores?.length, 'stores found. Error:', storesErr);

  const { data: subs, error: subsErr } = await client.from('subscriptions').select('*');
  console.log('Admin reading subscriptions:', subs?.length, 'subs found. Error:', subsErr);

  const { data: plans, error: plansErr } = await client.from('plans').select('*');
  console.log('Admin reading plans:', plans?.length, 'plans found. Error:', plansErr);

  const { data: news, error: newsErr } = await client.from('news').select('*');
  console.log('Admin reading news:', news?.length, 'news found. Error:', newsErr);

  const { data: feedbacks, error: feedErr } = await client.from('feedbacks').select('*');
  console.log('Admin reading feedbacks:', feedbacks?.length, 'feedbacks found. Error:', feedErr);

  const { data: txs, error: txsErr } = await client.from('balance_transactions').select('*');
  console.log('Admin reading balance_transactions:', txs?.length, 'txs found. Error:', txsErr);

  const { data: audits, error: auditErr } = await client.from('admin_audit_logs').select('*');
  console.log('Admin reading admin_audit_logs:', audits?.length, 'logs found. Error:', auditErr);

  console.log('\n--- TEST 2: Store Owner Login (demon1@lidini.com) ---');
  const storeClient = createClient(supabaseUrl, supabaseKey);
  const { data: ownerAuth, error: ownerAuthErr } = await storeClient.auth.signInWithPassword({
    email: 'demon1@lidini.com',
    password: 'password123'
  });

  if (ownerAuthErr || !ownerAuth.session) {
    console.error('❌ Store owner login failed:', ownerAuthErr);
    return;
  }
  console.log('✅ Store owner login success, user id:', ownerAuth.user.id);

  // Check owner's store
  const { data: myStore, error: myStoreErr } = await storeClient
    .from('stores')
    .select('*, subscriptions(*), products(*)')
    .eq('userId', ownerAuth.user.id)
    .maybeSingle();

  console.log('Owner reading own store:', myStore?.username, 'Error:', myStoreErr);

  // Check public view reading for any store
  const { data: pubStores, error: pubErr } = await storeClient.from('public_stores').select('*');
  console.log('Reading public_stores view:', pubStores?.length, 'stores found. Error:', pubErr);

  console.log('\n🎉 ALL CONNECTIVITY TESTS COMPLETED!');
}

testFullConnectivity().catch(console.error);
