import requests
import time
import random
import uuid

# Define your branches (Regional Nodes)
BRANCHES = [
    {"name": "Chennai-Branch", "url": "http://10.220.5.168:3000/process-transaction"}, # Laptop 1
    {"name": "Bangalore-Branch", "url": "http://10.220.5.124:3001/process-transaction"}, # Laptop 2 IP

]

def generate_transaction(branch_name):
    trigger_high_value = random.random() < 0.2 
    trigger_malicious_ip = random.random() < 0.1 
    
    amount = random.randint(50000, 100000) if trigger_high_value else random.randint(10, 49999)
    ip_addr = "192.168.1.50" if trigger_malicious_ip else f"10.0.0.{random.randint(1, 255)}"
    
    return {
        "transactionId": str(uuid.uuid4()),
        "userId": f"USER_{random.randint(1000, 9999)}",
        "amount": amount,
        "location": branch_name, # Current branch
        "ipAddress": ip_addr,
        "isKnownMaliciousIP": trigger_malicious_ip,
        "timestamp": time.strftime('%Y-%m-%d %H:%M:%S')
    }

def run_simulator():
    print("🚀 Distributed Simulator started...")
    
    while True:
        # Pick a random branch to send the transaction to
        target_branch = random.choice(BRANCHES)
        tx_data = generate_transaction(target_branch["name"])
        
        print(f"\n📡 Sending to {target_branch['name']} ({target_branch['url']})")
        print(f"   Amt: {tx_data['amount']} | IP: {tx_data['ipAddress']}")
        
        try:
            response = requests.post(target_branch["url"], json=tx_data)
            
            if response.status_code == 200:
                result = response.json()
                print(f"   ✅ SUCCESS: Cloud Verdict -> {result['cloud_verdict']} (Score: {result['risk_score']})")
            elif response.status_code == 403:
                print(f"   ❌ EDGE BLOCK: {response.json()['reason']}")
            else:
                print(f"   ⚠️ ERROR: {response.status_code}")
                
        except Exception as e:
            print(f"   ❗ Branch at {target_branch['url']} is unreachable.")
            
        time.sleep(2)

if __name__ == "__main__":
    run_simulator()