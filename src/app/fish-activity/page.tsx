import { redirect } from "next/navigation";

/** Trips now live in the journal and sea estimates in Explore. Old links land on the trips. */
export default function Page() {
  redirect("/catches");
}
