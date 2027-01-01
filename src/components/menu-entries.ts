/** What can be opened from the menu, beside the tabs. */
import type { Href } from 'expo-router';

import type { IconName } from './icon';

export type MenuEntry = { href: Href; label: string; icon: IconName };

const addPlace: MenuEntry = { href: '/new-location', label: 'new_location.title', icon: 'addPlace' };
const contributions: MenuEntry = {
  href: '/contributions',
  label: 'contributions.title',
  icon: 'report',
};
const newUploads: MenuEntry = { href: '/new-uploads', label: 'new_uploads.title', icon: 'photo' };
const webshop: MenuEntry = { href: '/webshop', label: 'menu.Webshop', icon: 'cart' };
const profile: MenuEntry = { href: '/profile', label: 'profile.title', icon: 'account' };
const settings: MenuEntry = { href: '/settings', label: 'app.common.settings', icon: 'settings' };
/** Also a tab; its icon carries the number of unread messages. */
export const CHAT_ENTRY: MenuEntry = { href: '/chat', label: 'chat.title', icon: 'chat' };

/** Everything, grouped, for the menu page. */
export const MENU_GROUPS: { title: string; entries: MenuEntry[] }[] = [
  { title: 'app.menu.places', entries: [addPlace, contributions, newUploads] },
  {
    title: 'app.account.title',
    entries: [
      CHAT_ENTRY,
      profile,
      { href: '/profile/edit', label: 'app.profile.edit', icon: 'edit' },
      { href: '/profile/search', label: 'profile.tabs.search_users.title', icon: 'users' },
      settings,
    ],
  },
  {
    title: 'menu.Webshop',
    entries: [
      webshop,
      { href: '/webshop/cart', label: 'webshop.webshop_popup_cart.title', icon: 'cart' },
    ],
  },
  {
    title: 'app.menu.help',
    entries: [
      { href: '/support/news', label: 'support.news.title', icon: 'news' },
      { href: '/support/faq', label: 'app.support.faq', icon: 'help' },
      { href: '/support/feedback', label: 'support.menu_items.feedback', icon: 'feedback' },
      { href: '/support/about', label: 'support.menu_items.about', icon: 'info' },
    ],
  },
];

/** The side menu of wide screens has room for these next to the tabs. */
export const RAIL_ENTRIES: MenuEntry[] = [
  addPlace,
  contributions,
  newUploads,
  webshop,
  { href: '/support', label: 'support.title', icon: 'help' },
  settings,
  profile,
];
