import type { Metadata } from "next";
import Workspace from "../../components/workspace";

export const metadata: Metadata = { title: "Read-only demo · UdyamVaani AI" };

export default function Demo() {
  return <Workspace demo />;
}
