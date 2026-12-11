import { permanentRedirect } from "next/navigation";

/** Wallets merged into KOLs (wallet dossiers still live at /w/[address]; search finds any wallet). */
export default function WalletsRedirect() {
  permanentRedirect("/kols");
}
