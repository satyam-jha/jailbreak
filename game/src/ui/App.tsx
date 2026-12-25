import rooms from '../../config/rooms.json';

export function App() {
  return (
    <header className="room-title">
      <h1>{rooms.cell.name}</h1>
    </header>
  );
}
