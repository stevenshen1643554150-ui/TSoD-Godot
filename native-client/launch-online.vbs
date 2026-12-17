Option Explicit
Dim files, shell, folder, marker, stream, version, pattern, executable, quote, activations, item, candidate, gameFile
Set files = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
folder = files.GetParentFolderName(WScript.ScriptFullName)
marker = files.BuildPath(folder, "current-version.txt")
If Not files.FileExists(marker) Then WScript.Quit 1
Set stream = files.OpenTextFile(marker, 1, False)
version = Trim(Replace(Replace(stream.ReadAll, vbCr, ""), vbLf, ""))
stream.Close
Set pattern = New RegExp
pattern.Pattern = "^[0-9]{14}$"
If Not pattern.Test(version) Then WScript.Quit 1
gameFile = ChrW(27425) & ChrW(20803) & ChrW(21484) & ChrW(21796) & ".exe"
activations = files.BuildPath(folder, "activated")
If files.FolderExists(activations) Then
    For Each item In files.GetFolder(activations).Files
        If LCase(files.GetExtensionName(item.Name)) = "txt" Then
            candidate = files.GetBaseName(item.Name)
            If pattern.Test(candidate) And StrComp(candidate, version, 0) > 0 Then
                If files.FileExists(files.BuildPath(folder, "versions\" & candidate & "\" & gameFile)) Then version = candidate
            End If
        End If
    Next
End If
executable = files.BuildPath(folder, "versions\" & version & "\" & gameFile)
If Not files.FileExists(executable) Then WScript.Quit 1
quote = Chr(34)
shell.CurrentDirectory = files.GetParentFolderName(executable)
shell.Run quote & executable & quote, 1, False
