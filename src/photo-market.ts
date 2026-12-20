import type { Currency } from './currency';

export const photoSubjects = [
  { name:'Auto',category:'Voertuigen en onderdelen',subcategory:'Auto’s',
    terms:['auto','personenauto','car','sedan','hatchback','minivan','suv','stationwagen','sportwagen','voertuig'],
    labels:/sports car|convertible|limousine|minivan|racer|cab,|jeep|beach wagon|station wagon|pickup/ },
  { name:'Motorfiets',category:'Voertuigen en onderdelen',subcategory:'Motorfietsen',
    terms:['motorfiets','motorbike','motorcycle','brommer','scooter','bromfiets'], labels:/moped|motor scooter/ },
  { name:'Fiets',category:'Sport en recreatie',subcategory:'Buiten',
    terms:['fiets','mountainbike','racefiets','bike','bicycle'], labels:/bicycle|mountain bike|tandem/ },
  { name:'Smartphone',category:'Elektronica',subcategory:'Telefoons',
    terms:['smartphone','telefoon','mobiele telefoon','mobiel','gsm','cell phone','iphone'],
    labels:/cellular telephone|cell phone|mobile phone/ },
  { name:'Harde schijf',category:'Elektronica',subcategory:'Computers',
    terms:['harde schijf','harddisk','hard disk','hard disk drive','harddisk drive','hard disc','hdd'],
    labels:/hard disc|hard disk|fixed disk/ },
  { name:'Laptop',category:'Elektronica',subcategory:'Computers',
    terms:['laptop','notebook','macbook'], labels:/laptop|notebook computer/ },
  { name:'Monitor',category:'Elektronica',subcategory:'Computers',
    terms:['monitor','beeldscherm','computerscherm'], labels:/monitor|screen, crt/ },
  { name:'Televisie',category:'Elektronica',subcategory:"Tv's",
    terms:['televisie','tv','television','smart tv'], labels:/television/ },
  { name:'Camera',category:'Elektronica',subcategory:"Camera's",
    terms:['camera','fotocamera','digitale camera','spiegelreflex'], labels:/reflex camera|digital camera|polaroid/ },
  { name:'Luidspreker',category:'Elektronica',subcategory:'Audio',
    terms:['luidspreker','speaker','boxen','bluetooth speaker'], labels:/loudspeaker/ },
  { name:'Toetsenbord',category:'Elektronica',subcategory:'Computers',
    terms:['toetsenbord','keyboard'], labels:/computer keyboard|typewriter keyboard/ },
  { name:'Bank',category:'Wonen',subcategory:'Meubels',
    terms:['bank','zitbank','bankstel','sofa','driezitsbank','tweezitsbank','hoekbank'], labels:/studio couch|sofa|day bed/ },
  { name:'Stoel',category:'Wonen',subcategory:'Meubels',
    terms:['stoel','stoelen','eetkamerstoel','bureaustoel','chair','fauteuil'], labels:/folding chair|barber chair|rocking chair|throne/ },
  { name:'Tafel',category:'Wonen',subcategory:'Meubels',
    terms:['tafel','eettafel','salontafel','bureau','table'], labels:/dining table|pool table|desk/ },
  { name:'Koelkast',category:'Wonen',subcategory:'Apparaten',
    terms:['koelkast','ijskast','fridge','refrigerator'], labels:/refrigerator/ },
  { name:'Wasmachine',category:'Wonen',subcategory:'Apparaten',
    terms:['wasmachine','washing machine','washer'], labels:/washer, automatic washer|washing machine/ },
  { name:'Magnetron',category:'Wonen',subcategory:'Keuken',
    terms:['magnetron','microwave','combi magnetron'], labels:/microwave/ },
  { name:'Schoenen',category:'Kleding en mode',subcategory:'Schoenen',
    terms:['schoenen','schoen','sneakers','sportschoenen','sneaker','laarzen'], labels:/running shoe|loafer|sandal|clog|boot/ },
  { name:'Rugzak',category:'Kleding en mode',subcategory:'Accessoires',
    terms:['rugzak','schooltas','backpack'], labels:/backpack|rucksack/ },
  { name:'Kinderwagen',category:'Baby en kind',subcategory:'Babyartikelen',
    terms:['kinderwagen','buggy','wandelwagen','stroller'], labels:/baby buggy|stroller/ },
  { name:'Halter',category:'Sport en recreatie',subcategory:'Fitness',
    terms:['halter','halters','dumbbell','dumbbells','gewichten','barbell'], labels:/dumbbell|barbell/ },
  { name:'Boormachine',category:'Gereedschap',subcategory:'Elektrisch gereedschap',
    terms:['boormachine','accuboormachine','drill','boor'], labels:/power drill/ },
];

export type PhotoTerms = { query: string; category: string };
export type PhotoAssessment = {
  prices: { count: number; low: number | null; high: number | null; median: number | null };
  listings: { id: string; title: string; price: number; currency?: Currency; condition: string; district: string }[];
  interested: number;
  opportunities: { id: string; query: string; category: string; district: string }[];
};

export type PhotoOffer = {
  photo?: File;
  title: string;
  category: string;
  subcategory: string;
  district: string;
  price: string;
  targetRequest?: string;
};
