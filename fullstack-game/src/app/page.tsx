
export default function Home() {
  return (
    <div>
      <header className="flex justify-end px-6 py-4">
        <form action="/api/logout" method="post">
          <button
            type="submit"
            className="rounded-md border border-current/20 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Logout
          </button>
        </form>
      </header>
      <h1 className="px-6">Hello World</h1>
    </div>
  );
}
