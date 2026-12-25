# Single sign-on (SSO) and SCIM

Whispmind can let people sign in with their company account, through any OpenID Connect provider: Microsoft Entra
ID (formerly Azure AD), Google Workspace, Okta, Keycloak, Authentik… With SCIM, the provider can also create
accounts and disable people who leave, within minutes.

Everything is set in **Administration > Single sign-on (SSO)**. This guide walks through Microsoft Entra ID; other
providers ask for the same things under other names.

## 1. Register Whispmind in Entra ID

In the [Entra admin center](https://entra.microsoft.com), as an administrator who can register applications:

1. **Applications > App registrations > New registration.**
   - Name: `Whispmind`. An app registered earlier under another name keeps working: only the name people see
     differs, and renaming it is optional.
   - Supported account types: **Accounts in this organizational directory only** (single tenant).
   - Redirect URI: platform **Web**, and the address shown in Whispmind under "Redirect URI":
     `https://<your Whispmind>/api/auth/sso/callback`.
2. On the app's **Overview**, note the **Application (client) ID** and the **Directory (tenant) ID**.
3. **Certificates & secrets > New client secret.** Copy its **Value** (not its ID) right away. A secret lasts 24
   months at most: put a reminder in your calendar to make a new one before it runs out, and paste it in Whispmind.
4. **API permissions**: the default `User.Read` is enough; Whispmind asks for `openid`, `profile` and `email`, which
   need no admin consent.
5. Optional, to let only some people in: **Enterprise applications > Whispmind > Properties > Assignment required?
   Yes**, then **Users and groups > Add user/group**.

## 2. Set it in Whispmind

In Administration > Single sign-on (SSO):

| Field | Value |
| --- | --- |
| Button name | `Microsoft` (the button reads "Sign in with Microsoft") |
| Issuer URL | `https://login.microsoftonline.com/<tenant ID>/v2.0` |
| Client ID | the Application (client) ID |
| Client secret | the secret's Value |

Then:

- **New accounts**: who gets an account the first time they sign in.
  - *Only existing accounts and invited people* (the default): accounts that already exist are linked by their
    e-mail address, and invitations work as usual (by address, or with the link, followed by "Sign in with
    Microsoft"), while whoever sent them may still invite people.
  - *Anyone with an address in these domains*, e.g. `contoso.com`.
  - *Anyone who can sign in at the provider*: with "Assignment required" in Entra, that is the people and groups
    assigned to the app.
- **They arrive as** (for the last two): *Member*, the default, or *Guest*: they then see nothing until a page is
  shared with them, and an administrator can make them members later. People invited on a page as guests (see
  [EDITOR.md](EDITOR.md#guests)) can also sign in with the provider; they stay guests.
- **SSO session length**: 12 hours by default. After that, people go through Microsoft again: a click if they are
  still signed in there, the door closed if their account was disabled. Unlike other sign-ins
  ([DEPLOYMENT.md](DEPLOYMENT.md#how-long-a-sign-in-lasts)), these are never prolonged by using the app, nor by choosing
  a new password in **My account**.
- **Allow passwords too**: turn it off to make SSO the only way in. Administrators can always still sign in with
  their password ("Administrator? Sign in with a password" on the sign-in page), so a broken setup or an expired
  secret doesn't lock everyone out.

- **Link existing accounts by their e-mail address**: see [below](#linking-existing-accounts).

Save, then click **Try signing in**.

### Linking existing accounts

The first time someone signs in with SSO, Whispmind looks for an account with the same e-mail address and links it
to them; from then on they are recognised by the provider's id. This is what lets the people who already had a
password account, administrators included, move to SSO without doing anything.

It is safe as long as **the provider decides which address a person has**: Entra ID with a single tenant (as set
up above), Google Workspace, an Okta or Keycloak directory you run. It is not when people can pick their own
address at the provider without proving it is theirs (a provider open to anyone, a Keycloak with free sign-up and
no e-mail verification…): someone could type an administrator's address there and get their Whispmind account. In
that case, turn **Link existing accounts by their e-mail address** off: existing accounts keep signing in with
their password, and SSO only makes new accounts.

Whatever the setting, an address the provider marks as not verified (`email_verified: false`) is refused: it
neither links an account nor makes one. Whispmind itself doesn't need to send e-mail for any of this.

Whispmind reads a person's address from the `email` claim of the provider's ID token and from nothing else. Sign-in
names (`preferred_username`, `upn`) are not taken for addresses, even when they look like one: they never find, link
or make an account, and match neither an invitation nor an allowed domain. This does not make the `email` claim safe
in itself: the provider decides what stands in it, so what is said above (linking is safe only where the provider
decides which address a person has) holds for this claim unchanged. A provider that sends no `email` claim still signs
in the accounts already linked to it, by the provider's id; everybody else is refused with "The provider didn't give
an e-mail address for this account." That includes accounts made by SCIM or by an invitation whose owner has not
signed in through the provider yet: their first sign-in needs the claim, with the address the account has (SCIM takes
it from `emails`, and from `userName` only when there is none). Check that the provider sends the claim; with Entra ID
a person needs an e-mail address there, a sign-in name alone is not enough.

**Links made earlier stay.** Up to 6.1.0 the address was also read from `preferred_username` and `upn`. An account
linked then is still recognised by the provider's id and keeps signing in; the update removes no link. Where the
provider lets people choose their sign-in name, look in **Administration › Activity log**, as far back as the log is
kept, at two things:

- Where linking by address was on: the lines "Signed in" with "SSO" for accounts that single sign-on did not make
  itself (made at setup, by an invitation, by SCIM), whenever they were made, administrators first. Make sure that
  each sign-in was by the person the account belongs to.
- Whatever that setting: the lines "Account created" with "through SSO". A sign-in name could also use an invitation
  sent to somebody else, or pass for an address of an allowed domain.

Whispmind has no action that removes a link; disabling an account stops every sign-in to it, the linked one included.

### Other providers

The fields are the same everywhere; only the issuer URL and where to find the client change.

| Provider | Issuer URL | Where the client is made |
| --- | --- | --- |
| Google Workspace | `https://accounts.google.com` | Google Cloud console › APIs & Services › Credentials › OAuth client ID (Web application) |
| Okta | `https://<your org>.okta.com` | Applications › Create App Integration › OIDC, Web Application |
| Keycloak | `https://<host>/realms/<realm>` | Clients › Create client, with "Client authentication" on |
| Authentik | `https://<host>/application/o/<app slug>/` | Applications › Providers › OAuth2/OpenID Provider |

Give each the redirect URI shown in Whispmind, and allow the `openid`, `profile` and `email` scopes. With Google,
pick *Anyone with an address in these domains* with your Workspace domain rather than *Anyone who can sign in*,
which would be every Google account.

Notes:

- Whispmind asks the provider for its settings at `<issuer>/.well-known/openid-configuration`, then checks every
  sign-in with the provider's keys: the Whispmind server must be able to reach `login.microsoftonline.com` over
  HTTPS. People's browsers go there anyway.
- Use the tenant ID in the issuer, not `common` or `organizations`: only accounts of your organization can then
  sign in.
- Accounts are recognised by the provider's id after the first sign-in: someone whose address changes keeps their
  account.
- Accounts made through SSO have no password. "Forgot password" sends nothing to them while passwords are off.

## 3. Disable people who leave, and keep groups: SCIM

With SCIM, Entra tells Whispmind when someone is added to the app, renamed, disabled or removed. Whispmind then creates
the account, keeps its name and address up to date, or disables it and signs it out everywhere. Invitations that a
disabled person sent and nobody used yet stop working for good. Accounts are never deleted this way, only disabled, so
what people wrote stays; an administrator can delete them in Administration.

1. In Whispmind, in the SCIM part of the SSO settings, click **Turn on and make a token**. Copy the token: it is shown
   only once.
2. In Entra: **Enterprise applications > Whispmind > Provisioning > Get started**, mode **Automatic**:
   - Tenant URL: the "Tenant URL" shown in Whispmind, `https://<your Whispmind>/api/scim/v2`.
   - Secret token: the token.
   - **Test connection**, then **Save**.
3. Under **Mappings**, the user mappings can stay as they are: Whispmind uses `userName` and `emails` (the address),
   `displayName` (the name), `active` and `externalId`. Leave **Provision Microsoft Entra ID Groups** on to bring the
   groups assigned to the app: they become Whispmind groups (see [EDITOR.md](EDITOR.md#groups-of-people)), with the
   same members, and owners can share spaces and pages with them. Whispmind uses `displayName`, `externalId` and
   `members`. Turn it off to make groups only in Whispmind.
4. Under **Settings**, scope: *Sync only assigned users and groups* (recommended).
5. **Start provisioning.** Entra then syncs every 40 minutes or so; "Provision on demand" pushes one person at once.

Accounts that already exist in Whispmind are matched by their e-mail address, so turning SCIM on later is fine.
Whispmind never lets SCIM disable its last administrator. A group removed in Entra is deleted in Whispmind: what it
opened closes, the accounts of its members stay. Guests are never put in a group.

### When Whispmind isn't reachable from the internet

Signing in works on a private network: it is the browser that goes to Microsoft and comes back. SCIM is different:
it is Entra, in Microsoft's cloud, that calls Whispmind. If Whispmind is only reachable inside the company network,
either:

- install Microsoft's **provisioning agent** on a Windows server of the network, which relays the SCIM calls
  inside it (Entra ID P1 or P2 needed): see Microsoft's guide "Microsoft Entra on-premises application provisioning
  to SCIM-enabled apps", and give it the same tenant URL and token; or
- go without SCIM, and keep the SSO session length short: someone disabled in Entra can't sign in again, and loses
  access at the latest when their session ends.
