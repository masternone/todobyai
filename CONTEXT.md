# Todo by AI

Todo by AI helps people decide, organize, and complete their intended work.

## Language

**Task**:
A discrete piece of work a person intends to complete. Each Task belongs to exactly one Collection.
_Avoid_: Todo

**Collection**:
A named group of Tasks with a shared membership that determines who can view and act on them. Its Owner can change its name, and the same Owner cannot have two Collections with the same name.
_Avoid_: Task Collection, Task List, Project

**Private Collection**:
A User's automatically provided Collection, named Private, that only that User can access. It cannot be shared, renamed, or deleted.
_Avoid_: Personal Collection, Inbox

**Owner**:
The User who controls a Collection's membership and name, and can perform every Task action in that Collection.
_Avoid_: Admin

**Member**:
A User with access to a Collection who can create, edit, complete, reactivate, archive, restore, and delete its Tasks.
_Avoid_: Collaborator, Viewer

**Title**:
The required short text that identifies a Task in Task lists.
_Avoid_: Name, Summary

**Note**:
Optional longer text that gives additional context for a Task.
_Avoid_: Description

**Created Date**:
The date and time when a Task was created. Created Date is not editable.
_Avoid_: Created At

**Modified Date**:
The date and time when a Task was last changed. Modified Date changes when the Title, Note, Due Date, or Task State changes.
_Avoid_: Updated At

**Due Date**:
An optional date by which the User intends to complete a Task.
_Avoid_: Deadline

**Past Due**:
A display condition for a Task whose Due Date has passed. Past Due is not a Task State.
_Avoid_: Overdue

**Due Today**:
A display condition for a Task whose Due Date is today. Due Today is not a Task State.
_Avoid_: Today

**Task Filter**:
A Tasks choice that determines which Tasks are shown. The default Task Filter is All; other Task Filters include Past Due and Due Today.
_Avoid_: View Mode

**Collection Filter**:
A Tasks or Archive choice that shows Tasks from all accessible Collections or limits them to one Collection. Its default is All Collections, and in Tasks it combines with the Task Filter.
_Avoid_: Collection Search

**Task Sort**:
A Task surface choice that determines the order of shown Tasks. Task Sort options include Newest, Oldest, Recently Modified, By Due Date, and By Collection.
_Avoid_: Ordering

**Newest**:
A Task Sort that places Tasks with the Created Date closest to now first.
_Avoid_: Latest

**Oldest**:
A Task Sort that places Tasks with the Created Date farthest from now first.
_Avoid_: Earliest

**Recently Modified**:
A Task Sort that places Tasks with the Modified Date closest to now first.
_Avoid_: Recently Updated

**By Due Date**:
A Task Sort that places Tasks with Due Dates closest to now first, followed by Tasks without Due Dates ordered by Created Date closest to now first.
_Avoid_: Due Date Sort

**By Collection**:
A Task Sort that orders Tasks by Collection name A–Z, then by Newest within each Collection. Completed Tasks use Recently Modified within each Collection instead.
_Avoid_: Collection Sort

**Task State**:
The progress expectation for a Task. A Task State is Active, Completed, or Archived; a User can move a Task from Active to Completed or Archived, from Completed to Active or Archived, and from Archived to Active.
A shared Task has the same Task State for every User who can access it.
_Avoid_: Status

**Active**:
A Task State meaning further progress is expected. Newly created Tasks are Active by default.
_Avoid_: Open

**Completed**:
A Task State meaning no further progress is expected.
_Avoid_: Done

**Archived**:
A Task State meaning no further progress is expected and the User does not expect to see the Task in the main view.
_Avoid_: Hidden

**Tasks**:
The User's primary Task surface. Active Tasks are shown prominently, and Completed Tasks can be shown or hidden there by the User in a Completed section.
_Avoid_: Main View, Home, Dashboard

**Completed Section**:
An optional Tasks area for Completed Tasks, limited by the Task Filter and Collection Filter. It uses Recently Modified unless By Collection is selected, which orders by Collection name and then Recently Modified within each Collection.
_Avoid_: Done List

**Archive**:
A separate Task surface for Archived Tasks.
_Avoid_: Archived View, Archived Tasks, Hidden Tasks

**Splash Page**:
The public entry surface for people who have not signed in.
_Avoid_: Landing Page, Home Page

**Delete**:
A confirmed, non-recoverable action that removes a Task from the User's accessible Tasks.
_Avoid_: Remove

**User**:
A person who can create Tasks and collaborate on Tasks through Collection membership.
_Avoid_: Account, Workspace, Team

**External User Link**:
The stable identity that connects a User in Todo by AI to a managed user service.
_Avoid_: Local User Profile
