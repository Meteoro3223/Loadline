import { Link } from "react-router";
import { COPY } from "../copy.js";
import { PlaceholderPage } from "./PlaceholderPage.js";

export function NotFoundPage(): React.JSX.Element {
  return (
    <PlaceholderPage title={COPY.notFoundTitle} body={COPY.notFoundBody}>
      <Link
        to="/"
        className="mt-4 inline-block rounded-lg bg-[#0a2a5e] px-4 py-2 text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e9594]"
      >
        {COPY.notFoundBack}
      </Link>
    </PlaceholderPage>
  );
}
