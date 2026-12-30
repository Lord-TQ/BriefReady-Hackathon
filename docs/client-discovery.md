# Client review walkthrough

Start the production server after building the app. Choose **Start live Juniper** on Dashboard. This creates a real project using the current browser workspace. The storefront, enquiry and checkout are fictional. Use a separate browser profile for the client. Keep the invitation private.

1. Choose Share, Invite client and Copy invitation. Accept the link in the second browser. Select Clothing site and submit the draft.
2. In the owner browser use Inbox, Client request and Use request. Analyse it and open Resolve questions. Check the budget choices before sharing them. Send questions.
3. In the client browser refresh activity and open the pending questions. Answer one at a time. Skips stay open. Review and submit. Explore website designs, try scrolling, choose the layout and motion and submit preferences.
4. Refresh activity in the owner browser. Apply matching answers and review the brief. Open the design request, choose Include design in scope and request approval. The saved scope includes a reference to the design record. The client can send feedback or explicitly approve or reject that snapshot. Recheck readiness for remaining blockers.
5. In Development share a milestone and the Collection preview. Use Update to send a later progress report. Each report has a separate review. Open the preview as the client for pin and move suggestions. Use Online payments and submit a modification.
6. Open the modification in Inbox and use the request in Scope Replay. Compare, propose and request revision approval. Confirm whether to carry the previous approved design forward. Have the client review the revision. Send the Payments preview and have the client simulate checkout and approve delivery.
7. Submit Safari issue in the client browser. In Maintenance choose Bug report, open the request, select Use request and start a new cycle. This saves a separate child project. Parent permissions do not transfer. Use Previous project to return.

The catalogue uses versioned design-v1 JSON in feedback requests. Progress updates use immutable delivery reviews with the milestone name and percentage in the title. These records retain the existing server permissions and decision history. A reported percentage cannot change technical readiness. Reload activity for new responses. The developer's client view is a preview. Use the invitation for real decisions.

Run tests/discovery.mjs with Node and TEST_URL set to the server root on a disposable test database. It exercises separate owner and client browsers. The browser test creates real records.
