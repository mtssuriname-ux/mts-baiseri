// Run with Node 24. Never send messages to real devices.
import assert from 'node:assert/strict'
import {generateKeyPairSync,verify} from 'node:crypto'
import {wakeAndroid} from '../server/firebase.ts'
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048})
process.env.FCM_SERVICE_ACCOUNT_JSON=JSON.stringify({project_id:'mekemoni-c82ad',client_email:'test@example.invalid',private_key:privateKey.export({type:'pkcs8',format:'pem'})})
let exchanges=0
global.fetch=async (url,init)=>{
  if(url==='https://oauth2.googleapis.com/token'){
    const [header,claims,signature]=init.body.get('assertion').split('.')
    assert(verify('RSA-SHA256',Buffer.from(header+'.'+claims),publicKey,Buffer.from(signature,'base64url')))
    assert.equal(JSON.parse(Buffer.from(claims,'base64url')).scope,'https://www.googleapis.com/auth/firebase.messaging')
    exchanges++
    return Response.json({access_token:'mock',expires_in:3600})
  }
  assert.equal(url,'https://fcm.googleapis.com/v1/projects/mekemoni-c82ad/messages:send')
  assert.equal(init.headers.authorization,'Bearer mock')
  const {message}=JSON.parse(init.body)
  assert.deepEqual(message.data,{refresh:'alerts'})
  assert.equal(message.notification,undefined)
  if(message.token==='expired')return Response.json({error:{details:[{errorCode:'UNREGISTERED'}]}},{status:404})
  if(message.token==='retry')return Response.json({},{status:503})
  return Response.json({})
}
assert.deepEqual(await Promise.all(['valid','expired'].map(wakeAndroid)),[true,false])
assert.equal(exchanges,1)
await assert.rejects(wakeAndroid('retry'),/FCM send failed/)
console.log('Mocked FCM signature, single exchange, data-only delivery, expiry and retry passed')
