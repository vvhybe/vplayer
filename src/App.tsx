import { APP } from "./app";
import { Frame } from "./frame/Frame";
import { VPlayer } from "./VPlayer";

export function App() {
  return (
    <Frame app={APP}>
      <VPlayer />
    </Frame>
  );
}
