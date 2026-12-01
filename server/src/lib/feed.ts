/**
 * Feed XML no padrão VRSync (Grupo OLX/ZAP: ZAP Imóveis, Viva Real, OLX; também aceito por Imovelweb e outros).
 * Só entram imóveis publicados, disponíveis e com preço visível. Endereço exato só se a imobiliária permitiu.
 */
const x = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!));
const cdata = (s: unknown) => `<![CDATA[${String(s ?? '').replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`;

const TYPE: Record<string, [string, string]> = {
  apartamento: ['Residential', 'Residential / Apartment'], casa: ['Residential', 'Residential / Home'], casa_condominio: ['Residential', 'Residential / Condo'],
  sobrado: ['Residential', 'Residential / Sobrado'], kitnet: ['Residential', 'Residential / Kitnet'], cobertura: ['Residential', 'Residential / Penthouse'],
  terreno: ['Residential', 'Residential / Land Lot'], lote: ['Residential', 'Residential / Land Lot'],
  sala_comercial: ['Commercial', 'Commercial / Office'], loja: ['Commercial', 'Commercial / Business'], galpao: ['Commercial', 'Commercial / Industrial'], predio: ['Commercial', 'Commercial / Building'],
  fazenda: ['Residential', 'Residential / Farm Ranch'], sitio: ['Residential', 'Residential / Farm Ranch'], chacara: ['Residential', 'Residential / Farm Ranch'],
  terreno_rural: ['Residential', 'Residential / Farm Ranch'], propriedade_produtiva: ['Commercial', 'Commercial / Agricultural'],
};
const UF: Record<string, string> = { AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins' };
// Características conhecidas pelos portais (lista oficial em inglês); as demais ficam só na descrição.
const FEAT: [RegExp, string][] = [[/piscina/i, 'Pool'], [/churrasqueira/i, 'BBQ'], [/academia/i, 'Gym'], [/elevador/i, 'Elevator'], [/varanda|sacada/i, 'Balcony'], [/playground/i, 'Playground'],
  [/sal[aã]o de festas/i, 'Party Room'], [/portaria|porteiro/i, 'Concierge 24h'], [/mobiliado/i, 'Furnished'], [/ar[- ]condicionado/i, 'Cooling'], [/jardim/i, 'Garden Area'], [/quintal/i, 'Backyard'],
  [/lareira/i, 'Fireplace'], [/sauna/i, 'Sauna'], [/quadra/i, 'Sports Court'], [/aceita pet|pet friendly|animais/i, 'Pets Allowed'], [/vista (para o )?mar/i, 'Ocean View'], [/seguran[cç]a/i, 'Security Guard on Duty']];
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const money = (v: number) => (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, '');

export type FeedOrg = { name: string; email?: string | null; phone?: string | null; base: string; slug: string };
export function vrsync(org: FeedOrg, rows: any[], now = new Date()) {
  const listings = rows.map((p) => {
    const sale = p.purposes.includes('venda') ? num(p.price_sale) : null;
    const rent = p.purposes.includes('aluguel') || p.purposes.includes('temporada') ? num(p.price_rent) : null;
    if (!sale && !rent) return '';
    const [usage, ptype] = TYPE[p.subtype] ?? (p.kind === 'rural' ? ['Residential', 'Residential / Farm Ranch'] : ['Residential', 'Residential / Home']);
    const fees = p.recurring_fees ?? {};
    const condo = num(fees.condominio), iptu = num(fees.iptu);
    const areaM2 = p.area_unit === 'm2' ? num(p.area_total) : p.area_unit === 'ha' && num(p.area_total) ? Number(p.area_total) * 10000 : null;
    const built = num(p.area_built);
    const isLand = /Land Lot|Farm Ranch|Agricultural/.test(ptype);
    const feats = [...new Set((p.features ?? []).flatMap((f: string) => FEAT.filter(([re]) => re.test(f)).map(([, en]) => en)))] as string[];
    const exact = !!p.show_exact_location;
    const ad = p.address ?? {};
    const media = (p.photo_ids ?? []).map((id: string, i: number) => `<Item medium="image"${i === 0 ? ' primary="true"' : ''}>${x(`${org.base}/api/public/files/${id}`)}</Item>`).join('')
      + (p.videos ?? []).filter((v: any) => v?.provider === 'youtube' && /^[\w-]{6,20}$/.test(v.id)).slice(0, 1).map((v: any) => `<Item medium="video">${x(`https://www.youtube.com/watch?v=${v.id}`)}</Item>`).join('');
    return `<Listing><ListingID>${x(String(p.public_code).toUpperCase())}</ListingID><Title>${cdata(String(p.title).slice(0, 100))}</Title>
<TransactionType>${sale && rent ? 'Sale/Rent' : sale ? 'For Sale' : 'For Rent'}</TransactionType><PublicationType>${p.featured ? 'PREMIUM' : 'STANDARD'}</PublicationType>
<DetailViewUrl>${x(`${org.base}/v/${org.slug}/imovel/${p.public_code}`)}</DetailViewUrl>${media ? `<Media>${media}</Media>` : ''}
<Details><UsageType>${usage}</UsageType><PropertyType>${ptype}</PropertyType><Description>${cdata(p.description || p.title)}</Description>
${sale ? `<ListPrice currency="BRL">${money(sale)}</ListPrice>` : ''}${rent ? `<RentalPrice currency="BRL" period="${p.purposes.includes('aluguel') ? 'Monthly' : 'Daily'}">${money(rent)}</RentalPrice>` : ''}
${condo ? `<PropertyAdministrationFee currency="BRL">${money(condo)}</PropertyAdministrationFee>` : ''}${iptu ? `<YearlyTax currency="BRL">${money(iptu * 12)}</YearlyTax>` : ''}
${isLand ? (areaM2 ? `<LotArea unit="square metres">${Math.round(areaM2)}</LotArea>` : '') : `${built || areaM2 ? `<LivingArea unit="square metres">${Math.round((built || areaM2)!)}</LivingArea>` : ''}${built && areaM2 && areaM2 > built ? `<LotArea unit="square metres">${Math.round(areaM2)}</LotArea>` : ''}`}
${p.bedrooms != null ? `<Bedrooms>${Number(p.bedrooms)}</Bedrooms>` : ''}${p.bathrooms != null ? `<Bathrooms>${Number(p.bathrooms)}</Bathrooms>` : ''}${p.suites ? `<Suites>${Number(p.suites)}</Suites>` : ''}${p.parking != null ? `<Garage type="Parking Space">${Number(p.parking)}</Garage>` : ''}
${feats.length ? `<Features>${feats.map((f) => `<Feature>${x(f)}</Feature>`).join('')}</Features>` : ''}</Details>
<Location displayAddress="${exact ? 'All' : 'Neighborhood'}"><Country abbreviation="BR">Brasil</Country>${p.state ? `<State abbreviation="${x(p.state)}">${x(UF[String(p.state).toUpperCase()] ?? p.state)}</State>` : ''}${p.city ? `<City>${x(p.city)}</City>` : ''}${p.neighborhood ? `<Neighborhood>${x(p.neighborhood)}</Neighborhood>` : ''}
${exact && ad.logradouro ? `<Address>${x(ad.logradouro)}</Address>${ad.numero ? `<StreetNumber>${x(ad.numero)}</StreetNumber>` : ''}` : ''}${ad.cep ? `<PostalCode>${x(String(ad.cep).replace(/\D/g, ''))}</PostalCode>` : ''}
${exact && p.latitude != null && p.longitude != null && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude)) ? `<Latitude>${Number(p.latitude)}</Latitude><Longitude>${Number(p.longitude)}</Longitude>` : ''}</Location>
<ContactInfo><Name>${x(org.name)}</Name>${org.email ? `<Email>${x(org.email)}</Email>` : ''}${org.phone ? `<Telephone>${x(org.phone)}</Telephone>` : ''}<Website>${x(`${org.base}/v/${org.slug}`)}</Website></ContactInfo></Listing>`;
  }).filter(Boolean);
  return {
    count: listings.length,
    xml: `<?xml version="1.0" encoding="UTF-8"?>
<ListingDataFeed xmlns="http://www.vivareal.com/schemas/1.0/VRSync" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.vivareal.com/schemas/1.0/VRSync http://xml.vivareal.com/vrsync.xsd">
<Header><Provider>ImobFlow</Provider>${org.email ? `<Email>${x(org.email)}</Email>` : ''}<ContactName>${x(org.name)}</ContactName><PublishDate>${now.toISOString().slice(0, 19)}</PublishDate>${org.phone ? `<Telephone>${x(org.phone)}</Telephone>` : ''}</Header>
<Listings>${listings.join('\n')}</Listings></ListingDataFeed>`,
  };
}
