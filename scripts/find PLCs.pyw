import socket
import threading
import tkinter as tk
from tkinter import ttk, messagebox
import webbrowser
import json
import urllib.request
import urllib.error


# ============================================================
# Configuration
# ============================================================

UDP_PORT = 30718
RECEIVE_TIMEOUT = 2.0
HTTP_TIMEOUT = 5.0

DISCOVERY_REQUEST = bytes.fromhex("00 00 00 F6")
DISCOVERY_RESPONSE = bytes.fromhex("00 00 00 F8")


# ============================================================
# Network interface discovery
# ============================================================

def get_local_ipv4_addresses():

    addresses = set()

    hostname = socket.gethostname()

    try:
        host_addresses = socket.gethostbyname_ex(hostname)[2]

        for ip in host_addresses:
            if "." in ip:
                addresses.add(ip)

    except socket.error:
        pass

    try:

        sock = socket.socket(
            socket.AF_INET,
            socket.SOCK_DGRAM
        )

        sock.settimeout(0.2)

        for address in [
            ("8.8.8.8", 80),
            ("1.1.1.1", 80),
        ]:

            try:
                sock.connect(address)

                local_ip = sock.getsockname()[0]

                if local_ip and "." in local_ip:
                    addresses.add(local_ip)

            except socket.error:
                pass

        sock.close()

    except socket.error:
        pass

    return sorted(addresses)


# ============================================================
# UDP device discovery
# ============================================================

def discover_devices():

    devices = {}

    local_ips = get_local_ipv4_addresses()

    if not local_ips:
        return devices

    sock = socket.socket(
        socket.AF_INET,
        socket.SOCK_DGRAM
    )

    try:

        sock.setsockopt(
            socket.SOL_SOCKET,
            socket.SO_BROADCAST,
            1
        )

        sock.setsockopt(
            socket.SOL_SOCKET,
            socket.SO_REUSEADDR,
            1
        )

        sock.settimeout(RECEIVE_TIMEOUT)

        sock.bind(("", 0))

        for local_ip in local_ips:

            try:
                sock.setsockopt(
                    socket.SOL_IP,
                    socket.IP_MULTICAST_IF,
                    socket.inet_aton(local_ip)
                )
            except OSError:
                pass

            try:

                sock.sendto(
                    DISCOVERY_REQUEST,
                    (
                        "255.255.255.255",
                        UDP_PORT
                    )
                )

            except OSError as e:

                print(
                    f"Could not broadcast on "
                    f"{local_ip}: {e}"
                )

        while True:

            try:

                data, address = sock.recvfrom(4096)

            except socket.timeout:
                break

            except OSError:
                break

            if len(data) < 4:
                continue

            if data[:4] != DISCOVERY_RESPONSE:
                continue

            ip = address[0]

            # Read the complete device ID.
            device_id = data[4:].decode(
                "ascii",
                errors="replace"
            ).rstrip(
                "\x00\r\n "
            )

            if not device_id:
                device_id = "(Unknown)"

            key = (
                ip,
                device_id
            )

            if key not in devices:

                devices[key] = {
                    "ip": ip,
                    "device_id": device_id
                }

    finally:
        sock.close()

    return devices


# ============================================================
# HTTP API
# ============================================================

def get_device_data(ip):

    url = f"http://{ip}/api/data"

    request = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json"
        }
    )

    with urllib.request.urlopen(
        request,
        timeout=HTTP_TIMEOUT
    ) as response:

        raw_data = response.read()

    return json.loads(
        raw_data.decode("utf-8")
    )


# ============================================================
# Data Window
# ============================================================

class DataWindow(tk.Toplevel):

    UPDATE_INTERVAL = 1000  # milliseconds

    def __init__(
        self,
        parent,
        ip,
        device_id
    ):

        super().__init__(parent)

        self.ip = ip
        self.device_id = device_id

        self.running = True
        self.request_in_progress = False

        self.data = None

        self.title(
            f"Data - {device_id} ({ip})"
        )

        self.geometry(
            "1000x650"
        )

        self.minsize(
            750,
            450
        )

        self.create_widgets()

        self.protocol(
            "WM_DELETE_WINDOW",
            self.on_close
        )

        # Start first update immediately
        self.update_data()

    # ========================================================
    # GUI
    # ========================================================

    def create_widgets(self):

        main = ttk.Frame(
            self,
            padding=10
        )

        main.pack(
            fill=tk.BOTH,
            expand=True
        )

        # ----------------------------------------------------
        # Header
        # ----------------------------------------------------

        header = ttk.Frame(main)

        header.pack(
            fill=tk.X,
            pady=(0, 10)
        )

        ttk.Label(
            header,
            text=self.device_id,
            font=(
                "Segoe UI",
                14,
                "bold"
            )
        ).pack(
            side=tk.LEFT
        )

        ttk.Label(
            header,
            text=self.ip,
            font=(
                "Consolas",
                11
            )
        ).pack(
            side=tk.LEFT,
            padx=20
        )

        self.update_status_label = ttk.Label(
            header,
            text="Updating..."
        )

        self.update_status_label.pack(
            side=tk.LEFT,
            padx=20
        )

        self.stop_button = ttk.Button(
            header,
            text="Stop",
            command=self.toggle_updates
        )

        self.stop_button.pack(
            side=tk.RIGHT
        )

        # ----------------------------------------------------
        # Status
        # ----------------------------------------------------

        info_frame = ttk.LabelFrame(
            main,
            text="Status",
            padding=8
        )

        info_frame.pack(
            fill=tk.X,
            pady=(0, 10)
        )

        self.success_label = ttk.Label(
            info_frame,
            text="Success: -"
        )

        self.success_label.pack(
            side=tk.LEFT,
            padx=10
        )

        self.connected_label = ttk.Label(
            info_frame,
            text="Connected: -"
        )

        self.connected_label.pack(
            side=tk.LEFT,
            padx=10
        )

        self.message_label = ttk.Label(
            info_frame,
            text="Message: -"
        )

        self.message_label.pack(
            side=tk.LEFT,
            padx=10
        )

        self.timestamp_label = ttk.Label(
            info_frame,
            text="Timestamp: -"
        )

        self.timestamp_label.pack(
            side=tk.LEFT,
            padx=10
        )

        # ----------------------------------------------------
        # Notebook
        # ----------------------------------------------------

        notebook = ttk.Notebook(main)

        notebook.pack(
            fill=tk.BOTH,
            expand=True
        )

        # ====================================================
        # Modules tab
        # ====================================================

        modules_frame = ttk.Frame(
            notebook,
            padding=5
        )

        notebook.add(
            modules_frame,
            text="Modules"
        )

        self.create_module_table(
            modules_frame
        )

        # ====================================================
        # Raw JSON tab
        # ====================================================

        raw_frame = ttk.Frame(
            notebook,
            padding=5
        )

        notebook.add(
            raw_frame,
            text="Raw JSON"
        )

        self.raw_text = tk.Text(
            raw_frame,
            wrap=tk.NONE,
            font=(
                "Consolas",
                10
            )
        )

        self.raw_text.pack(
            side=tk.LEFT,
            fill=tk.BOTH,
            expand=True
        )

        raw_scroll = ttk.Scrollbar(
            raw_frame,
            orient=tk.VERTICAL,
            command=self.raw_text.yview
        )

        raw_scroll.pack(
            side=tk.RIGHT,
            fill=tk.Y
        )

        self.raw_text.configure(
            yscrollcommand=raw_scroll.set
        )

    # ========================================================
    # Module table
    # ========================================================

    def create_module_table(
        self,
        parent
    ):

        columns = (
            "module",
            "module_name",
            "channel",
            "channel_name",
            "type",
            "value",
            "unit"
        )

        self.tree = ttk.Treeview(
            parent,
            columns=columns,
            show="headings"
        )

        headings = {
            "module": "Module",
            "module_name": "Module Name",
            "channel": "Channel",
            "channel_name": "Name",
            "type": "Type",
            "value": "Value",
            "unit": "Unit"
        }

        widths = {
            "module": 70,
            "module_name": 180,
            "channel": 70,
            "channel_name": 120,
            "type": 70,
            "value": 120,
            "unit": 80
        }

        for column in columns:

            self.tree.heading(
                column,
                text=headings[column]
            )

            self.tree.column(
                column,
                width=widths[column],
                anchor=(
                    tk.CENTER
                    if column in (
                        "module",
                        "channel",
                        "type"
                    )
                    else tk.W
                )
            )

        vertical_scroll = ttk.Scrollbar(
            parent,
            orient=tk.VERTICAL,
            command=self.tree.yview
        )

        horizontal_scroll = ttk.Scrollbar(
            parent,
            orient=tk.HORIZONTAL,
            command=self.tree.xview
        )

        self.tree.configure(
            yscrollcommand=vertical_scroll.set,
            xscrollcommand=horizontal_scroll.set
        )

        self.tree.grid(
            row=0,
            column=0,
            sticky="nsew"
        )

        vertical_scroll.grid(
            row=0,
            column=1,
            sticky="ns"
        )

        horizontal_scroll.grid(
            row=1,
            column=0,
            sticky="ew"
        )

        parent.rowconfigure(
            0,
            weight=1
        )

        parent.columnconfigure(
            0,
            weight=1
        )

    # ========================================================
    # Update data
    # ========================================================

    def update_data(self):

        if not self.running:
            return

        # Don't start another HTTP request while the previous
        # request is still running.
        if not self.request_in_progress:

            self.request_in_progress = True

            thread = threading.Thread(
                target=self.fetch_data_thread,
                daemon=True
            )

            thread.start()

        # Schedule next update
        self.after(
            self.UPDATE_INTERVAL,
            self.update_data
        )

    # ========================================================
    # Background API request
    # ========================================================

    def fetch_data_thread(self):

        try:

            data = get_device_data(
                self.ip
            )

            self.after(
                0,
                self.update_display,
                data
            )

        except urllib.error.HTTPError as e:

            self.after(
                0,
                self.show_update_error,
                f"HTTP {e.code}: {e.reason}"
            )

        except urllib.error.URLError as e:

            self.after(
                0,
                self.show_update_error,
                f"Connection error: {e.reason}"
            )

        except json.JSONDecodeError as e:

            self.after(
                0,
                self.show_update_error,
                f"Invalid JSON: {e}"
            )

        except Exception as e:

            self.after(
                0,
                self.show_update_error,
                str(e)
            )

        finally:

            self.after(
                0,
                self.request_finished
            )

    # ========================================================
    # Request finished
    # ========================================================

    def request_finished(self):

        self.request_in_progress = False

    # ========================================================
    # Update display
    # ========================================================

    def update_display(
        self,
        data
    ):

        self.data = data

        # ----------------------------------------------------
        # Status
        # ----------------------------------------------------

        success = data.get(
            "success",
            False
        )

        connected = data.get(
            "connected",
            False
        )

        message = data.get(
            "message",
            ""
        )

        timestamp = data.get(
            "timestamp",
            ""
        )

        self.success_label.config(
            text=f"Success: {success}"
        )

        self.connected_label.config(
            text=f"Connected: {connected}"
        )

        self.message_label.config(
            text=f"Message: {message}"
        )

        self.timestamp_label.config(
            text=f"Timestamp: {timestamp}"
        )

        self.update_status_label.config(
            text="Updated"
        )

        # ----------------------------------------------------
        # Modules
        # ----------------------------------------------------

        self.update_module_table(
            data.get(
                "modules",
                []
            )
        )

        # ----------------------------------------------------
        # Raw JSON
        # ----------------------------------------------------

        raw_json = json.dumps(
            data,
            indent=2,
            ensure_ascii=False
        )

        self.raw_text.config(
            state=tk.NORMAL
        )

        self.raw_text.delete(
            "1.0",
            tk.END
        )

        self.raw_text.insert(
            "1.0",
            raw_json
        )

        self.raw_text.config(
            state=tk.DISABLED
        )

    # ========================================================
    # Update module table
    # ========================================================

    def update_module_table(
        self,
        modules
    ):

        # Remove existing rows
        for item in self.tree.get_children():
            self.tree.delete(item)

        # Add current data
        for module in modules:

            module_no = module.get(
                "moduleNo",
                ""
            )

            module_name = module.get(
                "name",
                ""
            )

            channels = module.get(
                "channels",
                []
            )

            for channel in channels:

                channel_no = channel.get(
                    "channelNo",
                    ""
                )

                channel_name = channel.get(
                    "name",
                    ""
                )

                channel_type = channel.get(
                    "type",
                    ""
                )

                value = channel.get(
                    "value",
                    ""
                )

                unit = channel.get(
                    "unit",
                    ""
                )

                self.tree.insert(
                    "",
                    tk.END,
                    values=(
                        module_no,
                        module_name,
                        channel_no,
                        channel_name,
                        channel_type,
                        value,
                        unit
                    )
                )

    # ========================================================
    # Update error
    # ========================================================

    def show_update_error(
        self,
        error
    ):

        self.update_status_label.config(
            text=f"Error: {error}"
        )

    # ========================================================
    # Start / stop updates
    # ========================================================

    def toggle_updates(self):

        if self.running:

            self.running = False

            self.stop_button.config(
                text="Start"
            )

            self.update_status_label.config(
                text="Updates stopped"
            )

        else:

            self.running = True

            self.stop_button.config(
                text="Stop"
            )

            self.update_status_label.config(
                text="Updating..."
            )

            self.update_data()

    # ========================================================
    # Close
    # ========================================================

    def on_close(self):

        self.running = False

        self.destroy()


# ============================================================
# Main Application
# ============================================================

class DiscoveryApp(tk.Tk):

    def __init__(self):

        super().__init__()

        self.title(
            "UDP Device Discovery"
        )

        self.geometry(
            "850x550"
        )

        self.minsize(
            700,
            450
        )

        self.scanning = False

        self.create_widgets()

    # ========================================================
    # GUI
    # ========================================================

    def create_widgets(self):

        main = ttk.Frame(
            self,
            padding=15
        )

        main.pack(
            fill=tk.BOTH,
            expand=True
        )

        # ----------------------------------------------------
        # Header
        # ----------------------------------------------------

        header = ttk.Frame(main)

        header.pack(
            fill=tk.X,
            pady=(0, 10)
        )

        ttk.Label(
            header,
            text="UDP Device Discovery",
            font=(
                "Segoe UI",
                16,
                "bold"
            )
        ).pack(
            side=tk.LEFT
        )

        self.scan_button = ttk.Button(
            header,
            text="Scan",
            command=self.start_scan
        )

        self.scan_button.pack(
            side=tk.RIGHT
        )

        # ----------------------------------------------------
        # Information
        # ----------------------------------------------------

        info_frame = ttk.LabelFrame(
            main,
            text="Discovery",
            padding=10
        )

        info_frame.pack(
            fill=tk.X,
            pady=(0, 10)
        )

        ttk.Label(
            info_frame,
            text=f"UDP Port: {UDP_PORT}"
        ).pack(
            side=tk.LEFT
        )

        self.status_label = ttk.Label(
            info_frame,
            text="Ready"
        )

        self.status_label.pack(
            side=tk.RIGHT
        )

        # ----------------------------------------------------
        # Device list
        # ----------------------------------------------------

        devices_frame = ttk.LabelFrame(
            main,
            text="Devices",
            padding=5
        )

        devices_frame.pack(
            fill=tk.BOTH,
            expand=True
        )

        self.canvas = tk.Canvas(
            devices_frame,
            highlightthickness=0
        )

        self.scrollbar = ttk.Scrollbar(
            devices_frame,
            orient=tk.VERTICAL,
            command=self.canvas.yview
        )

        self.device_container = ttk.Frame(
            self.canvas
        )

        self.device_container.bind(
            "<Configure>",
            lambda event: self.canvas.configure(
                scrollregion=self.canvas.bbox("all")
            )
        )

        self.canvas_window = self.canvas.create_window(
            (0, 0),
            window=self.device_container,
            anchor="nw"
        )

        self.canvas.configure(
            yscrollcommand=self.scrollbar.set
        )

        self.canvas.pack(
            side=tk.LEFT,
            fill=tk.BOTH,
            expand=True
        )

        self.scrollbar.pack(
            side=tk.RIGHT,
            fill=tk.Y
        )

        self.canvas.bind(
            "<Configure>",
            self.resize_device_container
        )

        self.show_message(
            "Press Scan to search for devices."
        )

    # ========================================================
    # Resize
    # ========================================================

    def resize_device_container(
        self,
        event
    ):

        self.canvas.itemconfigure(
            self.canvas_window,
            width=event.width
        )

    # ========================================================
    # Start scan
    # ========================================================

    def start_scan(self):

        if self.scanning:
            return

        self.scanning = True

        self.scan_button.config(
            state=tk.DISABLED
        )

        self.status_label.config(
            text="Scanning..."
        )

        self.clear_devices()

        thread = threading.Thread(
            target=self.scan_thread,
            daemon=True
        )

        thread.start()

    # ========================================================
    # Background scan
    # ========================================================

    def scan_thread(self):

        try:

            devices = discover_devices()

            self.after(
                0,
                self.display_devices,
                devices
            )

        except Exception as e:

            self.after(
                0,
                self.scan_error,
                str(e)
            )

    # ========================================================
    # Display devices
    # ========================================================

    def display_devices(
        self,
        devices
    ):

        self.scanning = False

        self.scan_button.config(
            state=tk.NORMAL
        )

        if not devices:

            self.status_label.config(
                text="No devices found"
            )

            self.show_message(
                "No devices responded to the discovery request."
            )

            return

        device_list = list(
            devices.values()
        )

        device_list.sort(
            key=lambda x: (
                tuple(
                    int(part)
                    for part in x["ip"].split(".")
                ),
                x["device_id"]
            )
        )

        self.status_label.config(
            text=f"{len(device_list)} device(s) found"
        )

        for device in device_list:

            self.add_device_row(
                device["device_id"],
                device["ip"]
            )

    # ========================================================
    # Device row
    # ========================================================

    def add_device_row(
        self,
        device_id,
        ip
    ):

        row = ttk.Frame(
            self.device_container,
            padding=8
        )

        row.pack(
            fill=tk.X
        )

        # Device name
        name_label = ttk.Label(
            row,
            text=device_id,
            font=(
                "Segoe UI",
                10,
                "bold"
            ),
            anchor=tk.W
        )

        name_label.pack(
            side=tk.LEFT,
            fill=tk.X,
            expand=True,
            padx=(5, 10)
        )

        # IP
        ttk.Label(
            row,
            text=ip,
            font=(
                "Consolas",
                10
            ),
            width=18,
            anchor=tk.W
        ).pack(
            side=tk.LEFT,
            padx=10
        )

        # Data
        ttk.Button(
            row,
            text="Data",
            command=lambda address=ip,
            name=device_id:
                self.open_data_window(
                    address,
                    name
                )
        ).pack(
            side=tk.RIGHT,
            padx=(5, 2)
        )

        # Open
        ttk.Button(
            row,
            text="Open",
            command=lambda address=ip:
                self.open_browser(
                    address
                )
        ).pack(
            side=tk.RIGHT,
            padx=(2, 5)
        )

        ttk.Separator(
            self.device_container,
            orient=tk.HORIZONTAL
        ).pack(
            fill=tk.X
        )

    # ========================================================
    # Open browser
    # ========================================================

    def open_browser(
        self,
        ip
    ):

        webbrowser.open(
            f"http://{ip}"
        )

    # ========================================================
    # Open Data window
    # ========================================================

    def open_data_window(
        self,
        ip,
        device_id
    ):

        DataWindow(
            self,
            ip,
            device_id
        )

    # ========================================================
    # Clear devices
    # ========================================================

    def clear_devices(self):

        for widget in (
            self.device_container.winfo_children()
        ):

            widget.destroy()

    # ========================================================
    # Show message
    # ========================================================

    def show_message(
        self,
        message
    ):

        self.clear_devices()

        ttk.Label(
            self.device_container,
            text=message,
            foreground="gray"
        ).pack(
            pady=30
        )

    # ========================================================
    # Error
    # ========================================================

    def scan_error(
        self,
        error
    ):

        self.scanning = False

        self.scan_button.config(
            state=tk.NORMAL
        )

        self.status_label.config(
            text="Error"
        )

        messagebox.showerror(
            "Scan Error",
            error
        )


# ============================================================
# Start
# ============================================================

if __name__ == "__main__":

    app = DiscoveryApp()

    app.mainloop()
