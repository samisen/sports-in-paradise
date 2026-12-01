/**
 * Site statistics: what visitors do, recorded without cookies and without
 * anything that identifies a person.
 *
 * A visit is a browser tab's session (sessionStorage), so it ends when the
 * tab closes; there is no lasting visitor id. No names, emails or IP
 * addresses are recorded, and visitors who send Do Not Track or Global
 * Privacy Control are not counted.
 */
export type EventType =
  /** a page was shown */
  | 'page_view'
  /** an "Enquire" link or button was used */
  | 'enquire_click'
  /** a WhatsApp link was used */
  | 'whatsapp_click'
  /** an email link was used */
  | 'email_click'
  /** the enquiry form was sent */
  | 'enquiry_submit'
  /** how far down a page the visitor got: 25, 50, 75 or 100 */
  | 'scroll_depth'
  /** time the page was visible, in ms (`data.ms`), sent when the visitor leaves it or hides the tab */
  | 'page_time'
  /**
   * a click anywhere on the page, for the heatmap: `data.a` names the part of
   * the page (`m3` = the page's fourth section, `h` header, `b` sticky bar,
   * `f` footer), `data.rx`/`data.ry` the position inside it from 0 to 1, and
   * `data.label` what was clicked
   */
  | 'click';

export type Device = 'mobile' | 'tablet' | 'desktop';

export interface AnalyticsEvent {
  /** milliseconds since 1970 */
  t: number;
  type: EventType;
  /** the visit (one browser tab) */
  s: string;
  path: string;
  /** set on a visit's first page view */
  source?: string;
  device?: Device;
  /** the visitor's time zone, on the first page view: a rough location without an IP address */
  tz?: string;
  /** event details: the tour enquired about, the scroll depth, a link label */
  data?: Record<string, string | number>;
}
