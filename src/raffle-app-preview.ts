import { installPreviewResponder } from './client';
import { appRelease } from './appRelease';
import type { Listing, ListingStatus } from './catalog';
import type { ProfileDetails } from './ProfileSettings';
import type { ProfileAppearanceData, ProfileImageKind } from './marketplace';
import { isCurrency } from './currency';
import type { RafflePosition } from './raffle';
import terms from './kerstvoorwaarden-concept.txt?raw';

export function startRaffleAppPreview(mediaReady: boolean, exampleProfile = false) {
  let account: { id: string; name: string; email: string } | null = null;
  let signedIn = false;
  let profile: ProfileDetails | null = null;
  let appearance: ProfileAppearanceData = { avatar:false,cover:false,bio:'',revision:1 };
  const profileImages = new Map<ProfileImageKind,string>();
  let ticketCodes: string[] = [];
  const listings = new Map<string,Listing>();
  if (exampleProfile) {
    account = { id:crypto.randomUUID(),name:'Robby',email:'robby@example.test' };
    profile = { name:'Robby',username:'robby',district:'Paramaribo',business:null };
    signedIn = true;
    ticketCodes = ['VOORBEELD-001'];
    const id = crypto.randomUUID();
    listings.set(id,{ id,title:'Gereedschapskist',seller_name:'robby',category:'Gereedschap',
      subcategory:'Handgereedschap',price:'500',currency:'SRD',status:'active',condition:'Nieuw',district:'Paramaribo',
      payment:'Alle betaalmethoden',description:'Testadvertentie voor het voorbeeldprofiel.',negotiable:true,test:true,photo_key:'toolbox' });
  }
  const slotCount = () => [...listings.values()].filter(item => item.status === 'active').length;
  const rowList = (services: boolean) => [...listings.values()].filter(item => item.status==='active' && (item.category==='Diensten')===services);
  function syncRaffleTickets(): RafflePosition {
    const product = [...listings.values()].some(item => item.category !== 'Diensten' && ['active','sold'].includes(item.status));
    const business = !!profile?.business;
    const count = product ? business ? appearance.avatar && appearance.cover ? 3 : 2 : 1 : 0;
    while (ticketCodes.length < count) ticketCodes.push(crypto.randomUUID());
    return { count,business,avatar:appearance.avatar,cover:appearance.cover,reason: !product ? 'product' : business && count === 2 ? 'images' : 'qualified',
      ticketCodes:ticketCodes.slice(0,count) };
  }
  installPreviewResponder((action, options, params) => {
    const writing = options?.method === 'POST';
    const json = typeof options?.body === 'string' ? JSON.parse(options.body) : {};
    switch (action) {
      case 'raffle':
        if (params?.mode==='summary') return { status:'open' };
        if (params?.mode==='access') return { allowed:false };
        return { status:'open',version:'concept 2026',terms,mediaReady,
          position:signedIn ? syncRaffleTickets():undefined };
      case 'session': return { user:signedIn ? account : null };
      case 'register':
        if (account) throw new Error('Er is al een testaccount in dit tabblad. Log in met je testmailadres.');
        account={ id:crypto.randomUUID(),name:json.name,email:json.email };
        profile={ name:json.name,username:json.username,district:'',business:json.business??null };
        signedIn=true;
        return { ok:true };
      case 'login':
        if (!account || account.email !== json.email) throw new Error('Maak in dit tabblad eerst een testaccount aan.');
        signedIn=true;
        return { ok:true };
      case 'logout': signedIn=false; return { ok:true };
      case 'profile':
        if (!signedIn || !profile) return null;
        if (writing) profile={ ...profile,username:json.username,district:json.district,business:json.business };
        return profile;
      case 'public-profile':
        if (!profile || params?.username !== profile.username) throw new Error('Dit profiel is niet beschikbaar in de preview.');
        return { username:profile.username,district:profile.district,business:profile.business,
          counts:{ products:rowList(false).length,services:rowList(true).length },appearance,
          items:rowList(params?.kind==='services'),next:null };
      case 'profile-appearance': {
        if (!signedIn) throw new Error('Log in met je testaccount.');
        if (writing && options?.body instanceof FormData) {
          const form=options.body;
          for (const kind of ['avatar','cover'] as const) {
            const image=form.get(kind);
            if (image instanceof File || form.has('remove_'+kind)) {
              const previous=profileImages.get(kind);
              if (previous) URL.revokeObjectURL(previous);
              if (image instanceof File) profileImages.set(kind,URL.createObjectURL(image));
              else profileImages.delete(kind);
            }
          }
          appearance={ avatar:profileImages.has('avatar'),cover:profileImages.has('cover'),
            bio:String(form.get('bio')??''),revision:appearance.revision+1 };
          syncRaffleTickets();
        }
        return appearance;
      }
      case 'publish':
      case 'edit': {
        const form=options?.body;
        if (!signedIn || !(form instanceof FormData)) throw new Error('Log in met je testaccount om een advertentie te plaatsen.');
        const field=(name:string)=>String(form.get(name)??'');
        const id=field('id');
        const currency=field('currency');
        listings.set(id,{ id,title:field('title'),seller_name:profile?.username,category:field('category'),subcategory:field('subcategory'),
          price:field('price')||null,currency:isCurrency(currency)?currency:'SRD',status:'active',
          condition:field('condition'),district:field('district'),payment:field('payment'),description:field('description'),
          negotiable:field('negotiable')==='on',test:true,photo_key:'toolbox' });
        syncRaffleTickets();
        return { id };
      }
      case 'status': {
        const row=listings.get(json.id);
        if (signedIn && row) listings.set(row.id,{...row,status:json.status as ListingStatus});
        syncRaffleTickets();
        return { id:json.id,status:json.status };
      }
      case 'mine-listing':
      case 'listing': return listings.get(params?.id??'')??null;
      case 'mine-page': return { items:[...listings.values()].filter(row=>row.status!=='removed'),next:null };
      case 'app-release': return appRelease;
      case 'site-copy': return params?.access ? { allowed:false } : { copy:[],layout:[] };
      case 'alerts': return { owner:account?.id,items:[] };
      case 'moderation': return { allowed:false };
      case 'marketplace-stats': return { registeredUsers:account?1:0,availableListings:slotCount() };
      case 'slots': return { used:slotCount(),capacity:100,verified:false,pending:false,declined:false };
      case 'exchange-rate': return { rate:null };
      case 'discovery': return { items:[],next:null };
      case 'discovery-history':
      case 'storefront-categories': return [];
      case 'profile-dashboard': return { metrics:{active:slotCount(),sold:0,total:listings.size,views:0},listings:[],admin:false };
      default:
        if (writing) throw new Error('Deze handeling is niet beschikbaar in de oefenomgeving.');
        return {};
    }
  },(action,params) => {
    if (action==='profile-photo' && (params.kind==='avatar' || params.kind==='cover')) return profileImages.get(params.kind);
    if (action==='photo' && listings.has(params.id)) return '/test-photos/toolbox.webp';
    return undefined;
  });
}
