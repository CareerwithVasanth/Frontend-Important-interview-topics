// The index route of the mini app. It is lazy too, so its chunk is requested as soon as this chapter opens.
export default function Home() {
  return (
    <div>
      <h3>🏠 Home</h3>
      <p>
        Welcome to <b>Acme Admin</b>, a pretend app. Every page in this little app is a separate file loaded with{' '}
        <code>React.lazy()</code>, so each one becomes its own chunk.
      </p>
      <p className="muted small">
        This page came from <code>pages/Home.jsx</code>. It loaded when you opened the chapter because it is the default
        route. Click <b>Dashboard</b>, <b>Reports</b> or <b>Settings</b> and watch the chunk log and the Network tab.
      </p>
    </div>
  );
}
