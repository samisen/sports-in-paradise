import { BRAND } from '../brand';
import { FAQS, HOME, HOST, INCLUDED, NOT_INCLUDED, PAYMENT, SITE_PHOTOS } from '../content/site';
import { TOURS } from '../content/tours';
import { ContentSection, Field } from './types';

/**
 * Every section the admin panel can edit, and the fields in each.
 *
 * To make something else editable: add a field here whose `key` is a path
 * into the section's `root` object. Nothing else needs to change; the editor
 * builds its form from these definitions.
 */

const DAY_KINDS = [
  ['arrival', 'Arrival'], ['assessment', 'Assessment'], ['sport', 'Training'], ['culture', 'Discover'],
  ['recovery', 'Recover'], ['off', 'Day off'], ['community', 'Connect'], ['finale', 'Finale'], ['departure', 'Departure'],
].map(([value, label]) => ({ value, label }));

const TOUR_FIELDS: Field[] = [
  { key: 'name', label: 'Name', type: 'text' },
  { key: 'short', label: 'Short name', type: 'text', help: 'Used in menus and filters, for example "Padel".' },
  { key: 'badge', label: 'Label', type: 'text', help: 'Shown above the title, for example "Flagship".' },
  { key: 'tagline', label: 'One line', type: 'text', help: 'Shown on the home page card and under the title.' },
  { key: 'description', label: 'Search engine description', type: 'textarea' },
  { key: 'nights', label: 'Nights', type: 'number' },
  { key: 'days', label: 'Days', type: 'number' },
  { key: 'group', label: 'Group size', type: 'text', help: 'For example "8 to 12 guests".' },
  { key: 'priceFromUsd', label: 'Price from (USD, per person)', type: 'number' },
  { key: 'ledBy', label: 'Hosted by (role)', type: 'text' },
  { key: 'thread.name', label: 'The thread: name', type: 'text', help: 'The story of the trip, for example "The Paradise Cup".' },
  { key: 'thread.text', label: 'The thread: text', type: 'textarea' },
  { key: 'intro', label: 'The story', type: 'textarea' },
  { key: 'bestFor', label: 'Best for', type: 'textarea' },
  { key: 'season.note', label: 'Season', type: 'textarea' },
  {
    key: 'journey', label: 'Day by day', type: 'list', itemLabel: 'Day',
    item: [
      { key: 'day', label: 'Day', type: 'text' },
      { key: 'kind', label: 'Kind', type: 'select', options: DAY_KINDS },
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'text', label: 'Text', type: 'textarea' },
    ],
  },
  {
    key: 'facts', label: 'Fact sheet', type: 'list', itemLabel: 'Fact',
    item: [
      { key: 'label', label: 'Label', type: 'text' },
      { key: 'value', label: 'Value', type: 'textarea' },
    ],
  },
  { key: 'includedExtra', label: 'Also included on this tour', type: 'lines' },
  { key: 'hero', label: 'Main photos', type: 'photos', help: 'The first is the hero and the home page card.' },
  { key: 'gallery', label: 'Gallery', type: 'photos', help: 'The first three appear on the tour page.' },
  { key: 'whatsapp', label: 'WhatsApp message', type: 'textarea', help: 'Prefilled when a visitor taps WhatsApp on this page.' },
];

export const SECTIONS: ContentSection[] = [
  {
    id: 'contact',
    group: 'Site',
    title: 'Contact details',
    description: 'Email, WhatsApp, location and reply time, shown across the site.',
    preview: '/enquire',
    root: BRAND,
    fields: [
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'whatsapp', label: 'WhatsApp number', type: 'text', help: 'With country code, for example +62 812 3456 7890.' },
      { key: 'location', label: 'Location', type: 'text' },
      { key: 'hours', label: 'Office hours', type: 'text' },
      { key: 'replyWithin', label: 'Reply promise', type: 'text' },
      { key: 'signature', label: 'Signature', type: 'text' },
    ],
    afterWrite: () => {
      // wa.me needs the number as digits only
      (BRAND as { whatsappDigits: string }).whatsappDigits = BRAND.whatsapp.replace(/\D/g, '');
    },
  },
  {
    id: 'home',
    group: 'Home page',
    title: 'Home page text',
    description: 'The hero, the experiences intro, what makes us different and the Bali lifestyle.',
    preview: '/',
    root: HOME,
    fields: [
      { key: 'heroHeadline', label: 'Hero headline', type: 'lines', help: 'One line per row. The last line is set in italics.' },
      { key: 'heroSub', label: 'Hero subline', type: 'text' },
      { key: 'heroButton', label: 'Hero button', type: 'text' },
      { key: 'heroVideo', label: 'Hero video (.mp4 address)', type: 'url', help: 'Muted and looping. Leave empty to show the hero photos instead.' },
      { key: 'signature', label: 'Signature line', type: 'text', help: 'Separate the words with "·".' },
      { key: 'experiencesEyebrow', label: 'Experiences: small title', type: 'text' },
      { key: 'experiencesHeading', label: 'Experiences: heading', type: 'text' },
      { key: 'experiencesLede', label: 'Experiences: intro', type: 'textarea' },
      { key: 'differentEyebrow', label: 'Different: small title', type: 'text' },
      { key: 'differentHeading', label: 'Different: heading', type: 'text' },
      { key: 'differentEmphasis', label: 'Different: heading, in italics', type: 'text' },
      {
        key: 'differentiators', label: 'Different: points', type: 'list', itemLabel: 'Point',
        item: [
          { key: 'title', label: 'Title', type: 'text' },
          { key: 'text', label: 'Text', type: 'textarea' },
        ],
      },
      { key: 'lifestyleEyebrow', label: 'Lifestyle: small title', type: 'text' },
      { key: 'lifestyleHeading', label: 'Lifestyle: heading', type: 'text' },
      { key: 'lifestyleEmphasis', label: 'Lifestyle: heading, in italics', type: 'text' },
      {
        key: 'lifestyle', label: 'Lifestyle: rows', type: 'list', itemLabel: 'Row',
        item: [
          { key: 'time', label: 'Time of day', type: 'text' },
          { key: 'text', label: 'Text', type: 'text' },
        ],
      },
      { key: 'closingHeading', label: 'Closing section: heading', type: 'text', help: 'Shown at the foot of every page.' },
      { key: 'closingEmphasis', label: 'Closing section: heading, in italics', type: 'text' },
      { key: 'closingLede', label: 'Closing section: text', type: 'textarea' },
    ],
  },
  {
    id: 'home-photos',
    group: 'Home page',
    title: 'Home page photos',
    description: 'The hero photographs, the Bali lifestyle photo and the host photo.',
    preview: '/',
    root: SITE_PHOTOS,
    fields: [
      { key: 'hero', label: 'Hero photos', type: 'photos', help: 'They cross-fade in this order. The first is also the video poster.' },
      { key: 'lifestyle', label: 'Bali lifestyle photo', type: 'photo' },
      { key: 'host', label: 'Host photo', type: 'photo', help: 'Shown in "Meet your host" on every tour page.' },
    ],
  },
  {
    id: 'host',
    group: 'Site',
    title: 'Meet your host',
    description: 'The host section on every tour page.',
    preview: '/tours/padel',
    root: HOST,
    fields: [
      { key: 'heading', label: 'Heading', type: 'text' },
      { key: 'text', label: 'Paragraphs', type: 'lines', help: 'One paragraph per row.' },
    ],
  },
  ...TOURS.map<ContentSection>((t) => ({
    id: `tour-${t.id}`,
    group: 'Experiences',
    title: t.name,
    description: `${t.nights} nights · ${t.group}`,
    preview: `/tours/${t.id}`,
    root: t,
    fields: TOUR_FIELDS,
  })),
  {
    id: 'booking',
    group: 'Booking and FAQ',
    title: 'Booking terms and inclusions',
    description: 'Payment terms, and what is and is not included on every tour.',
    preview: '/how-it-works',
    root: { payment: PAYMENT, included: INCLUDED, notIncluded: NOT_INCLUDED },
    fields: [
      { key: 'payment.deposit', label: 'Deposit', type: 'text' },
      { key: 'payment.balance', label: 'Balance', type: 'text' },
      { key: 'payment.currency', label: 'Payment', type: 'text' },
      { key: 'included', label: 'Included on every tour', type: 'lines' },
      { key: 'notIncluded', label: 'Not included', type: 'lines' },
    ],
  },
  {
    id: 'faq',
    group: 'Booking and FAQ',
    title: 'Frequently asked questions',
    description: 'The questions on the FAQ page.',
    preview: '/faq',
    root: { faqs: FAQS },
    fields: [
      {
        key: 'faqs', label: 'Questions', type: 'list', itemLabel: 'Question',
        item: [
          { key: 'question', label: 'Question', type: 'text' },
          { key: 'answer', label: 'Answer', type: 'textarea' },
        ],
      },
    ],
  },
];

export function sectionById(id: string | null | undefined): ContentSection | undefined {
  return SECTIONS.find((s) => s.id === id);
}
