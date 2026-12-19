import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.exec('create schema neon_auth;create table neon_auth."user"(id uuid primary key,email text,"emailVerified" boolean,name text);create table neon_auth.session(owner uuid references neon_auth."user" on delete cascade);')
for(const f of fs.readdirSync('migrations').sort()){
 if(!f.endsWith('.sql'))continue
 try{await db.exec('begin;'+fs.readFileSync('migrations/'+f,'utf8')+'\n;commit;')}catch(e){throw new Error(f+': '+e.message)}
}
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222'
await db.exec(`insert into neon_auth."user" values ('${a}','a@example.com',false,'A'),('${b}','b@example.com',false,'B');
insert into neon_auth.session values ('${a}'),('${b}');
insert into public.market_moderators values('${b}');
insert into public.listings(id,owner_id,title,category,subcategory,price,negotiable,condition,district,payment,photo_path)
select id,id::text,'Fiets','Wonen','',20,true,'Nieuw','Wanica','Contant','listings/'||id::text||'.webp' from neon_auth."user";
insert into public.listing_conversations(listing_id,buyer_id,seller_id) values ('${a}','${b}','${a}'),('${b}','${a}','${b}');
insert into public.listing_messages(id,conversation_id,sender_id,body) select gen_random_uuid(),id,buyer_id,'hello' from public.listing_conversations;
insert into public.search_requests(owner_id,query) values ('${a}','Fiets'),('${b}','Fiets');
insert into public.saved_sellers(user_id,seller_id,listing_id) values ('${b}','${a}','${a}');
insert into public.listing_viewers values ('${a}','test');`)
const val=async s=>Object.values((await db.query(s)).rows[0])[0]
await db.exec(`insert into public.push_devices(endpoint,owner_id,p256dh,auth_key,buyer_matches,seller_opportunities,chat_alerts) values ('example','${a}','x','x',false,false,true);
insert into public.listing_messages(id,conversation_id,sender_id,body) select gen_random_uuid(),id,buyer_id,'another' from public.listing_conversations where seller_id='${a}';`)
assert.equal(await val("select count(*) from public.push_queue where kind='chat'"),1)
const query=fs.readFileSync('server/alerts.ts','utf8').split('const rows=await sql`')[1].split('`')[0].replaceAll('${user.id}',"'"+a+"'")
const events=(await db.query(query.replaceAll('${preview}','true'))).rows
assert.equal(events.find(row=>row.tab==='chats').subject,'Fiets')
assert(events.find(row=>row.tab==='chats').excerpt)
const generic=(await db.query(query.replaceAll('${preview}','false'))).rows
assert(generic.every(row=>row.subject===null && row.excerpt===null && row.sender_name===null))
assert.equal(events.find(row=>row.tab==='chats').total,1)
console.log(events.map(row=>row.tab))
const delivery=fs.readFileSync('server/push.ts','utf8').split('const [device] = await sql`')[1].split('`')[0].replace(/\$\{job\.(\w+)\}/g,(_,key)=>'(select '+key+' from public.push_queue limit 1)')
assert.equal((await db.query(delivery)).rows.length,1)
await db.exec("delete from public.push_devices where endpoint='example'")
const c='33333333-3333-4333-8333-333333333333'
await db.exec(`insert into public.listing_conversations(listing_id,buyer_id,seller_id) values ('${a}','${c}','${a}')`)
const thread=await val(`select id from listing_conversations where buyer_id='${b}'`)
const other=await val(`select id from listing_conversations where buyer_id='${c}'`)
const act=(id,user,op)=>val(`select deal_action('${id}','${user}','${op}')`)
assert.equal(await act(thread,c,'request'),'missing')
assert.equal(await act(thread,b,'request'),'closed')
assert.equal(await act(thread,a,'request'),'request')
assert.equal(await act(thread,a,'confirm'),'closed')
assert.equal(await act(other,c,'confirm'),'closed')
assert.equal(await act(thread,b,'cancel'),'cancel')
await db.exec(`update listings set status='active' where id='${a}';
insert into listing_messages(id,conversation_id,sender_id,body,offer_status,offer_action,offer_amount)
values(gen_random_uuid(),'${thread}','${b}','Bod','accepted','offer',15)`)
assert.equal(await act(other,a,'request'),'other')
assert.equal(await act(thread,a,'request'),'request')
assert.equal(await act(thread,b,'confirm'),'confirm')
assert.equal(await act(thread,b,'confirm'),'closed')
assert.equal(await act(thread,a,'cancel'),'closed')
await assert.rejects(db.exec(`update listings set status='active' where id='${a}'`),/deal locked/)
await db.exec(`insert into market_reviews values ('${thread}','${a}','${b}',false,4,'Merci'),('${thread}','${b}','${a}',true,5,'Prima')`)
await assert.rejects(db.exec(`insert into market_reviews values ('${thread}','${a}','${b}',false,5,'Merci')`),/duplicate key/)
await db.exec(`update listings set photo_digest='abc' where id='${b}'`)
await assert.rejects(db.exec(`insert into listings(id,owner_id,title,category,subcategory,price,negotiable,condition,district,payment,photo_path,photo_digest)
select gen_random_uuid(),owner_id,title,category,subcategory,price,negotiable,condition,district,payment,'other','abc' from listings where id='${b}'`),/duplicate key/)
await assert.rejects(db.exec(`insert into listing_messages(id,conversation_id,sender_id,body)
select gen_random_uuid(),'${thread}','${a}','spam' from generate_series(1,5)`),/message rate/)
await db.exec(`insert into user_reports(reporter,subject,reason,details) values ('${a}','${b}','Spam','')`)
console.log('deal, review, duplicate and spam tests passed')
assert.equal(await val(`select erase_market_account('${b}','b@example.com')`),false)
assert.equal(await val(`select erase_market_account('${a}','wrong@example.com')`),false)
assert.equal(await val(`select erase_market_account('${a}','a@example.com')`),true)
for(const table of ['listings','search_requests','neon_auth.session','neon_auth."user"','photo_cleanup'])assert.equal(await val('select count(*) from '+table),1)
for(const table of ['listing_conversations','listing_messages','saved_sellers','listing_viewers','user_reports','market_deals','market_reviews'])assert.equal(await val('select count(*) from '+table),0)
for(const q of ['x@example.com','+597 123-4567','1234567','ｗｗｗ.example.com','wa.me/123'])assert.equal(await val("select safe_market_query('"+q+"')"),false)
assert.equal(await val("select safe_market_query('Toyota Tercel 1999')"),true)
await db.close()
console.log('isolated deletion and query tests passed')
