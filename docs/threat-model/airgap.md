# Airgap mode

Airgap mode lets users sign transactions on a phone kept offline. Users
keep the phone offline.

- The app warns users if it detects an active network connection.
- Users can inspect decoded requests before signing. Message requests
  appear as raw text.
- The extension compares the returned signed bytes with the approved
  request.
- Backup sync is off. Users move keys off the phone manually.
- The app recommends a new account if a key has been used online.
- Disabling airgap mode requires unlocking the app.

A valid finding would be:

- The phone signing different data from what it displayed.
- Backup sync continuing while airgap mode is on.
- Airgap mode being disabled without unlocking.

Out of scope: the phone connecting to a network, malware on the phone and
physical access to the device.
