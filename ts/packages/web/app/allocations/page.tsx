import { redirect } from 'next/navigation';

/** Allocations moved into the consolidated Info page. Redirect any old links/bookmarks. */
export default function AllocationsRedirect() {
  redirect('/info');
}
