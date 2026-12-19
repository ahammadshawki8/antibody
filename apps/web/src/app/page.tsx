import { buildStory } from "@antibody/contracts/mock";

// Placeholder until the Phase 2 screens are built. Confirms the web app reads the shared contracts.
export default function Home() {
  const story = buildStory();
  return (
    <main style={{ padding: 32, fontFamily: "monospace" }}>
      Antibody: mock story loaded, {story.events.length} events, {story.agents.length} agents.
    </main>
  );
}
