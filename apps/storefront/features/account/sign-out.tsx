import { signOut } from './actions';

export function SignOut() {
  return (
    <form action={signOut}>
      <button type="submit" className="cursor-pointer underline">
        Sign out
      </button>
    </form>
  );
}
