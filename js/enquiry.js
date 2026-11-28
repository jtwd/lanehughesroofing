// Sends the enquiry form to Formspree without leaving the page.
// Without JavaScript the form still posts normally and Formspree shows its own thank-you page.
const form = document.querySelector(".enquiry");

if (form) {
  const status = form.querySelector(".enquiry__status");
  const button = form.querySelector(".enquiry__send");
  const fallback = 'Please call Lane on <a href="tel:01380609380">01380&nbsp;609380</a> instead.';

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    button.disabled = true;
    button.textContent = "Sending…";
    status.className = "enquiry__status";
    status.textContent = "";

    try {
      const res = await fetch(form.action, {
        method: "POST",
        body: new FormData(form),
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error(String(res.status));

      const done = document.createElement("div");
      done.className = "enquiry enquiry--sent";
      done.tabIndex = -1;
      done.innerHTML =
        '<h3>Thanks, your message has been sent</h3>' +
        "<p>Lane will get back to you as soon as he can. If it’s urgent, call him on " +
        '<a href="tel:01380609380">01380&nbsp;609380</a>.</p>';
      form.replaceWith(done);
      done.focus();
    } catch {
      status.className = "enquiry__status enquiry__status--error";
      status.innerHTML = `Sorry, your message couldn’t be sent. ${fallback}`;
      button.disabled = false;
      button.textContent = "Send enquiry";
    }
  });
}
