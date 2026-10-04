import { Redirect } from "expo-router";
import { FeedbackState } from "../src/components/FeedbackState";
import { Screen } from "../src/components/Screen";
import { useAuth } from "../src/hooks/useAuth";

export default function Index() {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <Screen scroll={false}>
        <FeedbackState title="Preparando sesion" loading />
      </Screen>
    );
  }

  return <Redirect href={isAuthenticated ? "/home/home" : "/auth/login"} />;
}