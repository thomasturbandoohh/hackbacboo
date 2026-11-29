import { createFileRoute, redirect } from "@tanstack/react-router";

// The app has no public surface: / hands over to the panel, whose gate asks for sign-in.
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
});
