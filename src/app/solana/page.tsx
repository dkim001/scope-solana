import { permanentRedirect } from "next/navigation";

/** The Solana page moved to the home route ("/") in v5.1; old links land there. */
export default function SolanaRedirect() {
  permanentRedirect("/");
}
