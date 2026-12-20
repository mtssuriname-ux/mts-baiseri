import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { call } from './client';
import { currencies, convertMoney, formatMoney, isCurrency, isCurrentRate, type Currency, type ExchangeRate } from './currency';
import { listingPrice, type ListingAmount } from './marketplace';

const preferenceKey = 'sukufeni:currency';
const rateKey = 'sukufeni:usd-srd-rate';
const refreshMs = 15 * 60 * 1000;
const PricingContext = createContext<{ currency: Currency; rate: ExchangeRate | null; choose: (currency: Currency) => void }>({
  currency: 'SRD', rate: null, choose: () => {},
});

const rateNumber = new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

export function useExchangeRate() {
  const { rate } = useContext(PricingContext);
  return isCurrentRate(rate) ? { ...rate, label: '1 USD = ' + rateNumber.format(rate.srdPerUsd) + ' SRD' } : null;
}

function cachedRate() {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(rateKey) ?? 'null');
    return isCurrentRate(value) ? value : null;
  } catch {
    return null;
  }
}

export function PricingProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrency] = useState<Currency>(() => {
    try { return localStorage.getItem(preferenceKey) === 'USD' ? 'USD' : 'SRD'; }
    catch { return 'SRD'; }
  });
  const [rate, setRate] = useState(cachedRate);

  useEffect(() => {
    const controller = new AbortController();
    let refreshing = false;
    async function refresh() {
      if (!navigator.onLine || refreshing) return;
      refreshing = true;
      try {
        const { rate } = await call<{ rate: unknown }>('exchange-rate', { signal: controller.signal });
        if (!controller.signal.aborted && isCurrentRate(rate)) {
          setRate(rate);
          try { localStorage.setItem(rateKey, JSON.stringify(rate)); } catch { /* Storage is optional. */ }
        }
      } catch { /* Keep the previous rate until it expires. */ }
      finally {
        refreshing = false;
        if (!controller.signal.aborted) setRate(current => isCurrentRate(current) ? current : null);
      }
    }
    const timer = window.setInterval(() => {
      setRate(current => isCurrentRate(current) ? current : null);
      void refresh();
    }, refreshMs);
    window.addEventListener('online', refresh);
    void refresh();
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('online', refresh);
    };
  }, []);

  function choose(next: Currency) {
    setCurrency(next);
    try { localStorage.setItem(preferenceKey, next); } catch { /* Storage is optional. */ }
  }

  return <PricingContext.Provider value={{ currency, rate, choose }}>
    {children}
  </PricingContext.Provider>;
}

export function CurrencyChoices() {
  return currencies.map(currency => <option key={currency}>{currency}</option>);
}

export function CurrencySelector() {
  const { currency, rate, choose } = useContext(PricingContext);
  return <select className="currency-selector" aria-label="Valuta voor prijzen" value={currency}
    title={isCurrentRate(rate) ? `1 USD ≈ ${formatMoney(rate.srdPerUsd, 'SRD')} · ${rate.source}` : 'Koers niet beschikbaar'}
    onChange={event => { if (isCurrency(event.target.value)) choose(event.target.value); }}>
    <CurrencyChoices />
  </select>;
}

export function useListingPrices() {
  const { currency, rate } = useContext(PricingContext);
  const activeRate = isCurrentRate(rate) ? rate : null;
  return {
    rate: activeRate,
    priceText(item: ListingAmount) {
      const original = listingPrice(item);
      const source = item.currency ?? 'SRD';
      if (!activeRate || currency === source || item.price === null || item.price_mode === 'quote') return original;
      const price = convertMoney(Number(item.price), source, currency, activeRate);
      return '≈ ' + listingPrice({ ...item, price, currency });
    },
    needsRate(item: ListingAmount) {
      return item.price !== null && item.price_mode !== 'quote' && (item.currency ?? 'SRD') !== currency && !activeRate;
    },
  };
}

const observationDate = new Intl.DateTimeFormat('nl-NL', { timeZone: 'America/Paramaribo', dateStyle: 'medium' });

export function DisplayPrice({ item, details = false }: { item: ListingAmount; details?: boolean }) {
  const prices = useListingPrices();
  const display = prices.priceText(item);
  if (!details) return display;
  const original = listingPrice(item);
  if (display === original || !prices.rate) return <>{display}{prices.needsRate(item) &&
    <small className="price-origin">Koers niet beschikbaar. Originele prijs weergegeven.</small>}</>;
  return <>{display}<small className="price-origin">Origineel {original} · {prices.rate.source} · {observationDate.format(new Date(prices.rate.observedAt))}</small></>;
}

export function useDealsLabel() {
  const { priceText } = useListingPrices();
  return 'Onder ' + priceText({ price: 500 });
}
