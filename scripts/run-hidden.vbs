' Task Scheduler runs this so the sync never flashes a console window.
Set shell = CreateObject("WScript.Shell")
dir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
WScript.Quit shell.Run("""C:\Program Files\nodejs\node.exe"" """ & dir & "\sync.js""", 0, True)
