/**
 * The shape of the content the admin panel edits.
 *
 * The site's content still lives in the TypeScript files under
 * `core/content/` and `core/brand.ts`: they are the defaults. The admin panel
 * edits *overrides*, stored by a ContentRepository (this browser today,
 * Supabase later). At start-up the overrides are written onto those objects,
 * so every page shows the edited text without knowing about the CMS.
 */

export type FieldType =
  /** one line */
  | 'text'
  /** a paragraph */
  | 'textarea'
  | 'number'
  /** one of `options` */
  | 'select'
  /** an http(s) address */
  | 'url'
  /** a list of single lines, one per row */
  | 'lines'
  /** one photograph */
  | 'photo'
  /** an ordered list of photographs */
  | 'photos'
  /** a list of small records, each with the `item` fields */
  | 'list';

export interface Field {
  /** A path into the section's object: `name`, `thread.text`, `payment.deposit`. */
  key: string;
  label: string;
  type: FieldType;
  help?: string;
  options?: { value: string; label: string }[];
  /** For `list`: the fields of each record (text, textarea, number or select). */
  item?: Field[];
  /** For `list`: what one record is called, "Day", "Question". */
  itemLabel?: string;
}

export type SectionGroup = 'Site' | 'Home page' | 'Experiences' | 'Booking and FAQ';

/** One editable section of the site: the home page, a tour, the contact details. */
export interface ContentSection {
  id: string;
  group: SectionGroup;
  title: string;
  description: string;
  /** Where to see it on the site. */
  preview: string;
  /** The object the field keys point into. */
  root: object;
  fields: Field[];
  /** Runs after values are written, to keep derived values in step. */
  afterWrite?: () => void;
}

export type SectionValues = Record<string, unknown>;

/** What a repository stores: only the fields that differ from the defaults. */
export interface ContentOverrides {
  version: 1;
  updatedAt: string;
  sections: Record<string, SectionValues>;
}

export const EMPTY_OVERRIDES: ContentOverrides = { version: 1, updatedAt: '', sections: {} };
