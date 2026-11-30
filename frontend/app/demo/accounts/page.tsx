import type { Metadata } from "next";
import DemoAccounts from "../../../components/demo-accounts";

export const metadata: Metadata = {title:"Demo accounts · UdyamVaani AI"};

export default function DemoAccountsPage() {
  return <DemoAccounts />;
}
