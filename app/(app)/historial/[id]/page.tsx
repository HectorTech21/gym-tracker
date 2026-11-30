import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import Client from "./client";

// El id de la URL solo se conoce en tiempo de ejecución: se resuelve dentro de Suspense.
export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <Client />
    </Suspense>
  );
}
