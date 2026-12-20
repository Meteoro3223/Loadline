import { Link } from "react-router";
import { COPY } from "../copy.js";
import { PlaceholderPage } from "./PlaceholderPage.js";

export function NotFoundPage(): React.JSX.Element {
  return (
    <PlaceholderPage title={COPY.notFoundTitle} body={COPY.notFoundBody}>
      <Link
        to="/"
        className="mt-4 inline-block rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-accent-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {COPY.notFoundBack}
      </Link>
    </PlaceholderPage>
  );
}
