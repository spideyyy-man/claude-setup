' Task Scheduler runs this so the sync never flashes a console window.
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
node = "C:\Program Files\nodejs\node.exe"
' sync.js can't report a missing Node itself, so say it here: a log line, and a message that closes after 30 seconds.
If Not fso.FileExists(node) Then
  fso.OpenTextFile(fso.GetParentFolderName(dir) & "\sync.log", 8, True).WriteLine "ERROR node.exe not found at " & node
  shell.Popup "The claude-setup skill sync can't run: node.exe was not found at " & node, 30, "claude-setup sync", 48
  WScript.Quit 1
End If
WScript.Quit shell.Run("""" & node & """ """ & dir & "\sync.js""", 0, True)
