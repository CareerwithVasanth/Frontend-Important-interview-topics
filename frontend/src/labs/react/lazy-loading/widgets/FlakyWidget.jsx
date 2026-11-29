export default function FlakyWidget() {
  return (
    <p className="badge ok" style={{ fontSize: '0.85rem' }}>
      🎉 FlakyWidget loaded. Its chunk is now cached, so hiding and showing it again makes no new request.
    </p>
  );
}
